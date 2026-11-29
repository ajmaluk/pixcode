import finderIcon from "@/onboarding/assets/finder.png";
import terminalIcon from "@/onboarding/assets/terminal.png";
import feishuIcon from "@/onboarding/assets/feishu.png";
import type { DraftSuggestedPromptItem } from "@/v4/draftSuggestedPromptItems.js";

type RecommendedPrompt = DraftSuggestedPromptItem & {
  category: "development" | "office" | "finance" | "utility";
};

export const officeSuggestedPrompts: RecommendedPrompt[] = [
  {
    id: "official-0",
    category: "development",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/github/icon.png",
    label: {
      en: "Review recent changes in this repository and highlight what matters.",
    },
    prompt: {
      en: "Review recent changes in this repository and highlight what matters.",
    },
    plugin: {
      stableId: "github@pixcode-plugins-official",
      label: {
        en: "github",
      },
    },
  },
  {
    id: "official-1",
    category: "development",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/gitlab/icon.png",
    label: {
      en: "Review this branch and find issues to fix before submitting a merge request.",
    },
    prompt: {
      en: "Review this branch and find issues to fix before submitting a merge request.",
    },
    plugin: {
      stableId: "gitlab@pixcode-plugins-official",
      label: {
        en: "gitlab",
      },
    },
  },
  {
    id: "official-2",
    category: "development",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/mimosa/icon.png",
    label: {
      en: "Scan this project for security issues and prioritize high-risk fixes.",
    },
    prompt: {
      en: "Scan this project for security issues and prioritize high-risk fixes.",
    },
    plugin: {
      stableId: "mimosa@pixcode-plugins-official",
      label: {
        en: "mimosa",
      },
    },
  },
  {
    id: "official-3",
    category: "development",
    iconUrl: "https://docs.cloudbase.net/en/img/favicon.png",
    label: {
      en: "Build a to-do mini program with sign-in and data storage.",
    },
    prompt: {
      en: "Build a to-do mini program with sign-in and data storage.",
    },
    plugin: {
      stableId: "cloudbase-skills@pixcode-plugins-official",
      label: {
        en: "cloudbase-skills",
      },
    },
  },
  {
    id: "official-4",
    category: "development",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/video2code/icon.png",
    label: {
      en: "Recreate my website recording as an interactive page.",
    },
    prompt: {
      en: "Recreate my website recording as an interactive page.",
    },
    plugin: {
      stableId: "video2code@pixcode-plugins-official",
      label: {
        en: "video2code",
      },
    },
  },
  {
    id: "official-5",
    category: "development",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/browser-use/icon.png",
    label: {
      en: "Check my local website for layout and interaction issues.",
    },
    prompt: {
      en: "Check my local website for layout and interaction issues.",
    },
    plugin: {
      stableId: "browser-use@pixcode-plugins-official",
      label: {
        en: "browser-use",
      },
    },
  },
  {
    id: "official-6",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/lark-cli/icon.png",
    label: {
      en: "Review yesterday’s Lark work records and list today’s follow-ups.",
    },
    prompt: {
      en: "Review yesterday’s Lark work records and list today’s follow-ups.",
    },
    plugin: {
      stableId: "lark-cli@pixcode-plugins-official",
      label: {
        en: "lark-cli",
      },
    },
  },
  {
    id: "official-7",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/tencent-meeting-cli/icon.png",
    label: {
      en: "Summarize attendance at my most recent Tencent Meeting.",
    },
    prompt: {
      en: "Summarize attendance at my most recent Tencent Meeting.",
    },
    plugin: {
      stableId: "tencent-meeting-cli@pixcode-plugins-official",
      label: {
        en: "tencent-meeting-cli",
      },
    },
  },
  {
    id: "official-8",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/wecom-cli/icon.png",
    label: {
      en: "Review today’s WeCom calendar and to-dos and organize my work.",
    },
    prompt: {
      en: "Review today’s WeCom calendar and to-dos and organize my work.",
    },
    plugin: {
      stableId: "wecom-cli@pixcode-plugins-official",
      label: {
        en: "wecom-cli",
      },
    },
  },
  {
    id: "official-9",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/document-skills/icon.png",
    label: {
      en: "Turn my notes into a clearly formatted Word document.",
    },
    prompt: {
      en: "Turn my notes into a clearly formatted Word document.",
    },
    plugin: {
      stableId: "documents@pixcode-plugins-official",
      label: {
        en: "documents",
      },
    },
  },
  {
    id: "official-10",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/document-skills/icon.png",
    label: {
      en: "Analyze this Excel file, identify key trends and create charts.",
    },
    prompt: {
      en: "Analyze this Excel file, identify key trends and create charts.",
    },
    plugin: {
      stableId: "spreadsheets@pixcode-plugins-official",
      label: {
        en: "spreadsheets",
      },
    },
  },
  {
    id: "official-11",
    category: "office",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/video-agent/icon.png",
    label: {
      en: "Edit this long video into a one-minute highlight reel with subtitles.",
    },
    prompt: {
      en: "Edit this long video into a one-minute highlight reel with subtitles.",
    },
    plugin: {
      stableId: "video-agent-kit@pixcode-plugins-official",
      label: {
        en: "video-agent-kit",
      },
    },
  },
  {
    id: "official-12",
    category: "finance",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/corporate-due-diligence/icon.png",
    label: {
      en: "Perform due diligence on this company, focusing on relationships and business risks.",
    },
    prompt: {
      en: "Perform due diligence on this company, focusing on relationships and business risks.",
    },
    plugin: {
      stableId: "vet-companies@pixcode-plugins-official",
      label: {
        en: "vet-companies",
      },
    },
  },
  {
    id: "official-13",
    category: "finance",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/business-analysis/icon.png",
    label: {
      en: "Use this income and expense data to forecast cash flow for the next 13 weeks.",
    },
    prompt: {
      en: "Use this income and expense data to forecast cash flow for the next 13 weeks.",
    },
    plugin: {
      stableId: "run-fpa@pixcode-plugins-official",
      label: {
        en: "run-fpa",
      },
    },
  },
  {
    id: "official-14",
    category: "finance",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/portfolio-tracking/icon.png",
    label: {
      en: "Summarize today’s watchlist performance and notable announcements.",
    },
    prompt: {
      en: "Summarize today’s watchlist performance and notable announcements.",
    },
    plugin: {
      stableId: "watch-positions@pixcode-plugins-official",
      label: {
        en: "watch-positions",
      },
    },
  },
  {
    id: "official-15",
    category: "utility",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/skill-creator/icon.png",
    label: {
      en: "Turn my recurring workflow into a reusable skill.",
    },
    prompt: {
      en: "Turn my recurring workflow into a reusable skill.",
    },
    plugin: {
      stableId: "skill-creator@pixcode-plugins-official",
      label: {
        en: "skill-creator",
      },
    },
  },
  {
    id: "official-16",
    category: "utility",
    iconUrl: "https://pixcode.uthakkan.in/plugins/assets/pixcode-guide/icon.png",
    label: {
      en: "Review my PixCode configuration and suggest useful adjustments.",
    },
    prompt: {
      en: "Review my PixCode configuration and suggest useful adjustments.",
    },
    plugin: {
      stableId: "pixcode-guide@pixcode-plugins-official",
      label: {
        en: "pixcode-guide",
      },
    },
  },
];

export function getRecommendedPromptPool(
  isOfficeMode: boolean,
  occupation?: string | null,
): DraftSuggestedPromptItem[] {
  const preferred = occupation === "finance" ? "finance" : isOfficeMode ? "office" : "development";
  const eligible = officeSuggestedPrompts.filter(
    (item) => item.category !== "finance" || occupation === "finance",
  );
  return [
    ...eligible.filter((item) => item.category === preferred),
    ...eligible.filter((item) => item.category !== preferred),
  ];
}

export const defaultSuggestedPrompts: DraftSuggestedPromptItem[] = [
  {
    id: "office-organize",
    iconUrl: finderIcon,
    label: {
      en: "Help me see which files are taking up the most space on my computer.",
    },
    prompt: {
      en: "Help me see which files are taking up the most space on my computer.",
    },
  },
  {
    id: "office-clean",
    iconUrl: terminalIcon,
    label: {
      en: "Use Mole CLI to clean redundant files on my computer.",
    },
    prompt: {
      en: "Use Mole CLI to clean redundant files on my computer.",
    },
  },
  {
    id: "office-review",
    iconUrl: feishuIcon,
    label: {
      en: "Use Feishu CLI to review my work from yesterday and organize today’s to-dos.",
    },
    prompt: {
      en: "Use Feishu CLI to review my work from yesterday and organize today’s to-dos.",
    },
  },
];
