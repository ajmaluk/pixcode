import { useState } from "react";
import type { AppSettings } from "@pixcode/shared";
import type {
  IServiceAccessor,
  IProviderSettingsService,
  ProviderSettingsView,
} from "@pixcode/services";
import { ServiceProvider } from "@/hooks/useServices.js";
import { useProviderSettingsView } from "@/hooks/useProviderSettingsView.js";
import { useOffPeakEligibility } from "@/hooks/useOffPeakEligibility.js";
import { connectProviderSettingsSnapshot } from "@/lib/providerSettingsSnapshot.js";
import {
  useOffPeakTaskStore,
  isCurrentOffPeakCodingPlanSupported,
} from "@/store/offPeakTaskStore.js";
import { resolveOffPeakCreateBlockReason } from "@/settings/offPeakUiPresentation.js";

// Real Snapshot/Hook/Store/Access Control; only replaces Host RPC, does not take numbers, do not modify accounts or disks.
let revision = 1;
let supported = false;
let fail = false;
let listener: ((view: ProviderSettingsView) => void) | undefined;
const support = {
  supported: true,
  kind: "account-provider-team",
  providerFamily: "account-provider",
  providerId: "account:pixcode-team-coding-plan",
  selectedConnectionKey: "team-plan:test",
};
const services = {
  providerSettingsService: {
    onDidChange(callback: typeof listener) {
      listener = callback;
      return {
        dispose() {
          listener = undefined;
        },
      };
    },
    async getView() {
      return { revision, providers: [], providerTemplates: [] };
    },
  },
  codingPlanSubscriptionService: {
    async getOffPeakClientConfig() {
      return { enabled: true };
    },
  },
  offPeakTaskService: {
    async list() {
      return [];
    },
    async getCodingPlanSupport() {
      await fetch("/eligibility-rpc", {
        method: "POST",
        body: JSON.stringify({ call: "support", supported }),
      });
      if (fail) throw new Error("controlled RPC failure");
      return supported ? support : { supported: false };
    },
    async getTakeNumberAvailability() {
      await fetch("/eligibility-rpc", {
        method: "POST",
        body: JSON.stringify({ call: "availability" }),
      });
      return { canTakeNumber: true };
    },
  },
} as unknown as IServiceAccessor;
// The same entry statically imports multiple fixtures; only the current scene can occupy the global Snapshot to avoid mutual overwriting of connections.
if (new URLSearchParams(location.search).has("offpeak")) {
  void connectProviderSettingsSnapshot(services.providerSettingsService as IProviderSettingsService)
    .ready;
}
const settings = {
  providerFamilyDomain: "account-provider",
  providerFamilyConnectionSelections: { "account-provider": { kind: "team-coding-plan" } },
} as AppSettings;

function Entry({ name }: { name: string }) {
  const read = useProviderSettingsView();
  useOffPeakEligibility(
    settings,
    read.state.status === "ready" ? read.state.view.revision : undefined,
  );
  const state = useOffPeakTaskStore();
  const reason = resolveOffPeakCreateBlockReason({
    grayEnabled: state.grayConfig?.enabled === true,
    noPlan: !isCurrentOffPeakCodingPlanSupported(state.codingPlanSupport, settings),
    availabilityStatus: state.takeNumberAvailabilityStatus,
    canTakeNumber: state.takeNumberAvailability?.canTakeNumber,
  });
  return (
    <section>
      <button data-testid={`create-${name}`} disabled={reason !== null}>
        Create
      </button>
      <output data-testid={`status-${name}`}>{state.takeNumberAvailabilityStatus}</output>
      <button
        data-testid={`refresh-${name}`}
        onClick={() => void state.refreshCodingPlanSupport(services.offPeakTaskService)}
      >
        Refresh
      </button>
    </section>
  );
}

export function OffPeakEligibilityFixture() {
  const [second, setSecond] = useState(true);
  const publish = () => {
    revision += 1;
    listener?.({ revision, providers: [], providerTemplates: [] });
  };
  return (
    <ServiceProvider services={services}>
      <button
        data-testid="account-ready"
        onClick={() => {
          supported = true;
          fail = false;
          publish();
        }}
      >
        Account resolved
      </button>
      <button
        data-testid="account-off"
        onClick={() => {
          supported = false;
          publish();
        }}
      >
        Account signed out
      </button>
      <button
        data-testid="account-silent"
        onClick={() => {
          supported = true;
          fail = false;
        }}
      >
        Backend recovered without notification
      </button>
      <button
        data-testid="rpc-fail"
        onClick={() => {
          fail = true;
          publish();
        }}
      >
        Request failed
      </button>
      <button data-testid="second-entry" onClick={() => setSecond(!second)}>
        Second entry
      </button>
      <Entry name="automation" />
      {second && <Entry name="home" />}
    </ServiceProvider>
  );
}
