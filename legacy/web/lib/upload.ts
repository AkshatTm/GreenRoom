export type UploadFields = {
  topic: string;
  topicCategory: string;
  researchSeconds: number;
  targetSeconds: number;
  recordingDurationMs: number;
  introMarkMs: number | null;
  conclusionMarkMs: number | null;
};

export function buildUploadForm(recording: Blob, fields: UploadFields): FormData {
  const form = new FormData();
  form.append("recording", recording, "recording.webm");
  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value === null ? "" : String(value));
  }
  return form;
}

export function uploadSession(
  form: FormData,
  onProgress: (fraction: number) => void,
): Promise<{ id: string }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/sessions");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(JSON.parse(request.responseText) as { id: string });
      } else {
        reject(new Error("Upload failed"));
      }
    };
    request.onerror = () => reject(new Error("Upload failed"));
    request.send(form);
  });
}
