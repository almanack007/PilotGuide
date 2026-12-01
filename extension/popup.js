const open = document.querySelector('#open');
open.disabled = true;
let tab;
async function prepare() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith('https://app.letstranzact.com/v3/')) {
    document.querySelector('#status').textContent = 'Open TranZact first.';
    return;
  }
  await chrome.sidePanel.setOptions({ tabId: tab.id, path: 'panel.html?tab=' + tab.id, enabled: true });
  open.disabled = false;
}
prepare().catch(() => {
  document.querySelector('#status').textContent = 'Could not prepare PilotGuide for this tab. Refresh TranZact and reopen the toolbar popup.';
});
open.addEventListener('click', async () => {
  try {
    if (!tab?.url?.startsWith('https://app.letstranzact.com/v3/')) {
      document.querySelector('#status').textContent = 'Open TranZact first.';
      return;
    }
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  } catch {
    document.querySelector('#status').textContent = 'Could not open the guide. Try again from a TranZact tab.';
  }
});
