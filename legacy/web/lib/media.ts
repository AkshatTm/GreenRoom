export type MediaFailure = { title: string; help: string };

export function describeMediaError(error: unknown): MediaFailure {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return {
      title: "Camera or microphone access was blocked",
      help: "Click the camera icon in the address bar, allow camera and microphone for this site, then press Try again. Also check that your operating system allows the browser to use them.",
    };
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return {
      title: "No camera or microphone was found",
      help: "Connect a webcam and microphone, make sure they are enabled, then press Try again.",
    };
  }
  if (name === "NotReadableError") {
    return {
      title: "Camera or microphone is in use by another app",
      help: "Close other apps or tabs that use the camera or microphone, then press Try again.",
    };
  }
  return {
    title: "Could not start the camera and microphone",
    help: "Reload the page and try again.",
  };
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT") return !nonTextInputTypes.includes((target as HTMLInputElement).type);
  return tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

const nonTextInputTypes = ["range", "checkbox", "radio", "button"];

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}
