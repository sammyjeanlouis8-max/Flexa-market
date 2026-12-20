// Keep evidence in memory. Only the document type is persisted as a draft.
export function uploadIdentity(
  url: string,
  token: string,
  form: FormData,
  progress: (percent: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const fail = () => reject(new Error("Upload unavailable"));
    if (signal?.aborted) {
      fail();
      return;
    }
    xhr.open("POST", url);
    xhr.timeout = 120000;
    xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        progress(Math.floor((100 * event.loaded) / event.total));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = fail;
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : fail();
    xhr.onloadend = () => signal?.removeEventListener("abort", abort);
    signal?.addEventListener("abort", abort, { once: true });
    xhr.send(form);
  });
}
