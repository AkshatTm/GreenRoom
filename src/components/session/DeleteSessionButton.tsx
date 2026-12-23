import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api, isWeb } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog } from "@/components/ui";
import { errorMessage } from "@/lib/format";

type DeleteSessionButtonProps = {
  session: { id: string; sessionNumber: number; topic: string };
  onDeleted: () => void;
  iconOnly?: boolean;
};

export function DeleteSessionButton({ session, onDeleted, iconOnly = false }: DeleteSessionButtonProps) {
  const { showToast, refreshStreak } = useAppContext();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const confirm = async () => {
    setDeleting(true);
    try {
      await api.deleteSession(session.id);
    } catch (error) {
      showToast(errorMessage(error, "Could not delete this session. Try again."));
      setDeleting(false);
      return;
    }
    void refreshStreak();
    showToast(`Session #${session.sessionNumber} deleted`);
    setDeleting(false);
    setOpen(false);
    onDeleted();
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-label={iconOnly ? `Delete session #${session.sessionNumber}` : undefined}
        className={iconOnly ? "max-md:h-10 max-md:w-10" : "max-md:h-10"}
        onClick={() => setOpen(true)}
      >
        <span className="inline-flex items-center gap-2">
          <Trash2 aria-hidden="true" size={16} strokeWidth={1.8} />
          {!iconOnly && "Delete"}
        </span>
      </Button>
      <Dialog
        open={open}
        title={`Delete session #${session.sessionNumber}?`}
        onClose={() => {
          if (!deleting) setOpen(false);
        }}
        actions={
          <>
            <Button disabled={deleting} onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void confirm()}>
              Delete session
            </Button>
          </>
        }
      >
        <p className="m-0 text-text">{session.topic}</p>
        <p className="mt-2 mb-0">
          {isWeb
            ? "The recording and review will be permanently deleted from this browser."
            : "The recording moves to the Windows Recycle Bin. Its review and scores are deleted."}{" "}
          If you are signed in, it is removed from your other devices too.
        </p>
      </Dialog>
    </>
  );
}
