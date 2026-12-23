// The browser's file picker.

/** Resolves with the chosen files; empty when the user cancels. Call it directly from a click. */
export function pickFiles(options: { accept?: string; multiple?: boolean; folder?: boolean }): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    input.multiple = options.multiple ?? false;
    if (options.accept) input.accept = options.accept;
    if (options.folder) input.webkitdirectory = true;
    const finish = () => {
      input.remove();
      resolve([...(input.files ?? [])]);
    };
    input.addEventListener('change', finish);
    input.addEventListener('cancel', finish);
    // Safari on iOS only opens a picker that is part of the page.
    document.body.append(input);
    input.click();
  });
}

export const canPickFolders = () => 'webkitdirectory' in HTMLInputElement.prototype;

/** How many folders below the chosen one a file lies in. */
export const depthOf = (f: File) => f.webkitRelativePath.split('/').length - 2;
