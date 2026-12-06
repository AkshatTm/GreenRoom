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
      { keys: ["Enter"], label: "Start practice from Home or start research from Topic" },
    ],
  },
  {
    title: "Topic & Research",
    items: [
      { keys: ["R"], label: "Pick a new topic" },
      { keys: ["W"], label: "Write your own topic" },
      { keys: ["S"], label: "Start speaking now during research" },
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
      { keys: ["Space"], label: "Play or pause recording" },
      { keys: ["←", "→"], label: "Seek backward or forward 5 seconds" },
      { keys: ["↑", "↓"], label: "Move between checklist items" },
      { keys: ["0", "1", "2"], label: "Rate item Never, Sometimes, or Often" },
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
      <div className="flex flex-col gap-4">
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
