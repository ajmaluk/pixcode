import type {
  IProjectService,
  IRemoteProjectService,
  ProjectSidebarProps,
} from "@/project-sidebar/contract.js";

/**
 * Unspecified directory connection in transit for the same device. Host reuses this type of connect into the same logical session by device.
 * Renderers must also be merged by hostId to allow all waiters to share the same result and release responsibility.
 */
interface HostConnectionFlight {
  readonly sessionId: Promise<string>;
  waiters: number;
  claimed: boolean;
}

const hostConnectionFlights = new Map<string, HostConnectionFlight>();

function joinHostConnectionFlight(
  hostId: string,
  connect: () => Promise<string>,
): HostConnectionFlight {
  const current = hostConnectionFlights.get(hostId);
  if (current) {
    current.waiters += 1;
    return current;
  }
  const flight: HostConnectionFlight = { sessionId: connect(), waiters: 1, claimed: false };
  hostConnectionFlights.set(hostId, flight);
  return flight;
}

/** Exit without taking over; return true to indicate that you are the last waiter and no one is taking over, and you need to release this connection. */
function leaveHostConnectionFlight(hostId: string, flight: HostConnectionFlight): boolean {
  flight.waiters -= 1;
  if (flight.waiters > 0 || flight.claimed) return false;
  if (hostConnectionFlights.get(hostId) === flight) hostConnectionFlights.delete(hostId);
  return true;
}

/** Start binding the directory and take over the connection; the waiter who resumes later cannot bind the same session to other directories. */
function claimHostConnectionFlight(hostId: string, flight: HostConnectionFlight): void {
  if (flight.claimed) throw new Error("project.navigation-cancelled");
  flight.claimed = true;
  flight.waiters -= 1;
  if (hostConnectionFlights.get(hostId) === flight) hostConnectionFlights.delete(hostId);
}

/** The connection instance belongs to the Host; only the logical attachment is applied for/bound here, and the scope of another device is not reused according to the path. */
export async function attachRemoteProjectWorkspace(input: {
  hostId: string;
  workspacePath: string;
  workspaceIdentity: string;
  expectedMembershipId?: string;
  projectId?: string | null;
  projectService?: Pick<IProjectService, "readProjects">;
  remoteService: IRemoteProjectService;
  isCurrent?(): boolean;
  findSession(identity: string): { sessionId: string } | undefined;
  /** Wait for the items in the directory in transit to be reconnected or the source can be restored and disconnected; return immediately if it is not in transit. */
  waitForPendingConnection?(workspaceKey: string): Promise<void>;
  connect: ProjectSidebarProps["onConnectRemote"];
  bind(
    sessionId: string,
    path: string,
    isCurrent?: () => boolean | Promise<boolean>,
  ): Promise<void>;
  cancel: ProjectSidebarProps["onCancelRemoteProject"];
}): Promise<string> {
  const assertCurrent = () => {
    if (input.isCurrent?.() === false) throw new Error("project.navigation-cancelled");
  };
  // Reason for the bug: When the project is reconnected or the source is restored in transit, the tab owner is not yet available, and the navigation has immediately connected to the device and established another connection.
  // Compete with the reconnection tab (ZCT-2117174788253970432), and the recovery flight will be expanded during the recovery period. Now wait for the connection in transit
  // When finished, press the current owner again to reuse or build it yourself; connectHost may bring the device online and trigger the project to reconnect, so wait again before building it yourself.
  const settle = async () => {
    await input.waitForPendingConnection?.(input.workspaceIdentity);
    assertCurrent();
  };
  await settle();
  const host = await input.remoteService.connectHost(input.hostId);
  assertCurrent();
  const target = host.target;
  if (host.id !== input.hostId || !target) throw new Error("project.host-identity-changed");
  if (input.expectedMembershipId && host.membershipId !== input.expectedMembershipId)
    throw new Error("remote-project.host-removed");
  const validateMembership = async () => {
    if (input.expectedMembershipId) {
      const directory = await input.remoteService.readDirectory();
      if (
        !directory.hosts.some(
          (item) => item.id === input.hostId && item.membershipId === input.expectedMembershipId,
        )
      )
        throw new Error("remote-project.host-removed");
    }
    if (input.projectService && input.projectId) {
      const projects = await input.projectService.readProjects({ hostId: input.hostId });
      if (
        !projects.some(
          (project) =>
            project.id === input.projectId &&
            project.hostId === input.hostId &&
            !project.deleted &&
            project.roots.length === 1 &&
            project.roots[0]?.rootPath === input.workspacePath,
        )
      )
        throw new Error("project.not-found");
    }
    assertCurrent();
    return true;
  };
  // Both connection and binding will wait for the remote end; claim is executed before directory binding, marking this navigation to take over the connection.
  const bindWorkspace = async (sessionId: string, claim?: () => void) => {
    assertCurrent();
    // When the Host is removed and then added while waiting for a connection, the original request cannot be submitted for navigation as a new member.
    const guard =
      input.expectedMembershipId || input.projectService ? validateMembership : input.isCurrent;
    if (guard === validateMembership) await validateMembership();
    claim?.();
    if (guard) await input.bind(sessionId, input.workspacePath, guard);
    else await input.bind(sessionId, input.workspacePath);
    // Reason for the bug: When bind finds that the directory already has a tab owner (such as tab reconnection and navigation concurrency), it will reuse it and recycle this connection.
    // The old check requires that the owner must be this session, falsely reports successful reuse as workspace-identity-mismatch and discards navigation.
    // Now it only requires that the directory identity has fallen into a certain session (an error is still reported when the Host is bound to other identities), and returns the session.
    const bound = input.findSession(input.workspaceIdentity);
    if (!bound) throw new Error("project.workspace-identity-mismatch");
    return bound.sessionId;
  };

  // The directory will only be reused if it already has a session; connections reused by other projects cannot be canceled even if it fails.
  await settle();
  const existing = input.findSession(input.workspaceIdentity);
  if (existing) return await bindWorkspace(existing.sessionId);

  // Bug reason: The first Provisioning connection can last for more than ten seconds. During this period, clicking again will send connect again, and the Host will join it to the same
  // session. The old logic treats each connect result as "this creation", and the replaced old click will be released immediately after the late connection is successful.
  // The latest click then fails. In-flight connections are now merged by device: the replaced waiter only exits and is released by the taker or the last waiter.
  const flight = joinHostConnectionFlight(input.hostId, () => input.connect(target));
  let sessionId: string;
  try {
    sessionId = await flight.sessionId;
  } catch (error) {
    leaveHostConnectionFlight(input.hostId, flight);
    throw error;
  }
  let claimed = false;
  try {
    return await bindWorkspace(sessionId, () => {
      claimHostConnectionFlight(input.hostId, flight);
      claimed = true;
    });
  } catch (error) {
    if (claimed || leaveHostConnectionFlight(input.hostId, flight)) await input.cancel(sessionId);
    throw error;
  }
}
