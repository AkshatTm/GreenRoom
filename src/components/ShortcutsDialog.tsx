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
      { keys: ["Enter"], label: "Start practice from Home, continue from Topic, or start research" },
    ],
  },
  {
    title: "Device check, Topic & Research",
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
      { keys: ["Alt", "P"], label: "Play or pause from anywhere (including text boxes)" },
      { keys: ["Space"], label: "Play or pause (or toggle focused red flag)" },
      { keys: ["←", "→"], label: "Seek backward or forward 5 seconds" },
      { keys: ["Alt", "←", "→"], label: "Seek 5 seconds from anywhere (including text boxes)" },
      { keys: ["↑", "↓"], label: "Move between checklist items" },
      { keys: ["0", "1", "2"], label: "Rate item Missing, Partly, or Strong" },
      { keys: ["D"], label: "Expand or collapse focused item details" },
      { keys: ["Alt", "T"], label: "Insert [m:ss] timestamp inside a notes box" },
    ],
  },
];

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
      <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1">
        {groups.map((group) => (
          <div key={group.title}>
            <div className="mb-1.5 text-[12px] font-medium text-text-muted">
              {group.title}
            </div>
            <div className="flex flex-col divide-y divide-border rounded-control border border-border bg-bg">
              {group.items.map((item) => (
                <div
                  key={`${group.title}-${item.label}`}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="text-[13px] text-text">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
