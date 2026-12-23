import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  type LucideIcon,
} from "lucide-react";
import { Button, Dialog, Kbd } from "@/components/ui";

type ShortcutsDialogProps = {
  open: boolean;
  onClose: () => void;
};

const groups = [
  {
    title: "General",
    items: [
      { keys: ["?"], label: "Show or hide keyboard shortcuts" },
      {
        keys: ["Enter"],
        label:
          "Start practice from Home, continue from Topic, or start research",
      },
    ],
  },
  {
    title: "Device check, topic and research",
    items: [
      { keys: ["G"], label: "Toggle framing guide during device check" },
      { keys: ["R"], label: "Skip to another topic from the bank" },
      { keys: ["W"], label: "Write your own topic" },
      { keys: ["Esc"], label: "Go back to topic selection from timers" },
      { keys: ["K"], label: "Show or hide the technique guide card" },
      { keys: ["S"], label: "Start speaking now from timers or research" },
      { keys: ["Esc"], label: "Cancel count-in back to research" },
    ],
  },
  {
    title: "Speaking",
    items: [
      { keys: ["I"], label: "Mark intro ended" },
      { keys: ["C"], label: "Mark conclusion started" },
      { keys: ["Space"], label: "Stop recording" },
      { keys: ["Esc"], label: "Stop recording" },
    ],
  },
  {
    title: "Review",
    items: [
      {
        keys: ["Alt", "P"],
        label: "Play or pause from anywhere (including text boxes)",
      },
      { keys: ["Space"], label: "Play or pause (or toggle focused red flag)" },
      { keys: ["←", "→"], label: "Seek backward or forward 5 seconds" },
      {
        keys: ["Alt", "←", "→"],
        label: "Seek 5 seconds from anywhere (including text boxes)",
      },
      { keys: ["↑", "↓"], label: "Move between checklist items" },
      { keys: ["0", "1", "2"], label: "Rate item Missing, Partly, or Strong" },
      { keys: ["D"], label: "Expand or collapse focused item details" },
      {
        keys: ["Alt", "T"],
        label: "Insert [m:ss] timestamp inside a notes box",
      },
    ],
  },
];

const arrowKeys: Record<string, [LucideIcon, string]> = {
  "←": [ArrowLeft, "Left arrow"],
  "→": [ArrowRight, "Right arrow"],
  "↑": [ArrowUp, "Up arrow"],
  "↓": [ArrowDown, "Down arrow"],
};

function keyContent(key: string) {
  const arrow = arrowKeys[key];
  if (!arrow) return key;
  const [Icon, name] = arrow;
  return <Icon role="img" aria-label={name} size={16} strokeWidth={1.8} />;
}

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <Dialog
      open={open}
      title="Keyboard shortcuts"
      onClose={onClose}
      actions={
        <Button variant="primary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div
        tabIndex={0}
        role="region"
        aria-label="Shortcut list"
        className="flex max-h-[60dvh] flex-col gap-6 overflow-y-auto pr-2"
      >
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="m-0 mb-1 text-[13px] font-semibold text-text">
              {group.title}
            </h3>
            <dl className="m-0 divide-y divide-border">
              {group.items.map((item) => (
                <div
                  key={`${item.label}-${item.keys.join("+")}`}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <dt className="text-[13px] text-text-muted">{item.label}</dt>
                  <dd className="m-0 flex shrink-0 items-center gap-1">
                    {item.keys.map((key) => (
                      <Kbd key={key} className="!inline-flex">
                        {keyContent(key)}
                      </Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
