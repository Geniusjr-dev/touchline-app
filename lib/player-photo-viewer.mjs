export function showPlayerPhoto(dialog) {
  if (!dialog || dialog.open || typeof dialog.showModal !== "function") return null;

  dialog.showModal();

  const elements = [dialog.ownerDocument.documentElement, dialog.ownerDocument.body];
  const previousOverflow = elements.map((element) => element.style.overflow);
  elements.forEach((element) => { element.style.overflow = "hidden"; });

  let released = false;
  function unlock() {
    if (released) return;
    released = true;
    elements.forEach((element, index) => { element.style.overflow = previousOverflow[index]; });
    dialog.removeEventListener("close", onClose);
  }

  function onClose() {
    if (!dialog.open) unlock();
  }

  dialog.addEventListener("close", onClose);

  return () => {
    if (released) return;
    if (dialog.open) dialog.close();
    unlock();
  };
}
