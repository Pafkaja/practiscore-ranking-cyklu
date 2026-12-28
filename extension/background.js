"use strict";
// Klikniecie ikony otwiera strone rankingu (albo wraca do juz otwartej).
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("ranking.html");
  const open = await chrome.tabs.query({ url });
  if (open.length) {
    await chrome.tabs.update(open[0].id, { active: true });
    if (open[0].windowId !== undefined) await chrome.windows.update(open[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});
