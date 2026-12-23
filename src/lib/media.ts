export function resolveStreamedDuration(media: HTMLVideoElement): void {
  if (media.duration !== Infinity) return;
  media.addEventListener("seeked", () => (media.currentTime = 0), { once: true });
  media.currentTime = 1e101;
}
