import { guideFor, matchQuestion } from './guides.js';
import { inspectPage } from './point.js';

const byId = (id) => document.getElementById(id);
const host = 'http://127.0.0.1:8787';
const origins = [host + '/*'];
const status = (message) => { byId('status').textContent = message; };
const navigationStatus = (message) => { byId('navigation-status').textContent = message; };
let guide;
let guideId;
let run = 0;
let complete = false;
let step = 0;
let connected = false;
let recording;
let approvedTabId;
let previewUntil = 0;
let reviewDraft = false;
const toolbarTabId = Number(new URLSearchParams(location.search).get('tab'));
class ConnectionError extends Error {}

async function request(path, options) {
  const response = await fetch(host + path, { ...options, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error('Service request failed');
  return response.json();
}

function render() {
  byId('guide').hidden = false;
  byId('title').textContent = guide.title;
  const instruction = guide.steps[step][byId('locale').value.split('-')[0]];
  byId('step').textContent = `${step + 1} of ${guide.steps.length} · ${instruction}`;
  const auto = byId('mode').checked;
  byId('mode-state').textContent = auto ? 'Auto' : 'Manual';
  byId('back').hidden = auto;
  byId('next').hidden = auto;
  byId('back').disabled = step === 0;
  byId('next').disabled = step === guide.steps.length - 1;
  byId('form-shortcuts').hidden = complete || step < 5;
  byId('steps').replaceChildren(...guide.steps.map((entry, index) => {
    const row = document.createElement('li');
    row.textContent = entry.label;
    row.classList.toggle('done', complete || index < step);
    if (!complete && index === step) row.setAttribute('aria-current', 'step');
    return row;
  }));
}

function start(id) {
  run += 1;
  complete = false;
  previewUntil = 0;
  reviewDraft = false;
  guideId = id;
  guide = guideFor(id);
  step = 0;
  render();
  status('');
  navigationStatus('');
  if (byId('mode').checked) startAuto();
}

document.querySelectorAll('[data-guide]').forEach((button) => {
  button.onclick = () => start(button.dataset.guide);
});

byId('ask').onsubmit = async (event) => {
  event.preventDefault();
  const question = byId('question').value.trim();
  let id = matchQuestion(question);
  if (!id && connected) {
    try {
      const result = await request('/api/route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
      id = result.guide;
    } catch {
      status('AI routing is unavailable. Choose one of the two guides.');
      return;
    }
  }
  if (id === 'sales' || id === 'purchase') start(id);
  else status('Choose Purchase Order or Order Confirmation.');
};

byId('back').onclick = () => { step -= 1; render(); };
byId('next').onclick = () => { step += 1; render(); };
byId('locale').onchange = render;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function activeTranZactTab() {
  if (!Number.isInteger(toolbarTabId) || toolbarTabId <= 0) {
    throw new ConnectionError('Open PilotGuide from the toolbar on the TranZact tab.');
  }
  const tab = await chrome.tabs.get(toolbarTabId).catch(() => null);
  if (!tab?.active) throw new ConnectionError('Return to the TranZact tab you opened PilotGuide from.');
  if (!tab.url?.startsWith('https://app.letstranzact.com/v3/')) {
    throw new ConnectionError('Open TranZact in the active Chrome tab.');
  }
  if (/^\/v3\/(login|logout)(?:\/|$)/.test(new URL(tab.url).pathname)) {
    throw new ConnectionError('Sign in on TranZact, then connect PilotGuide.');
  }
  return tab;
}

async function currentTab() {
  const tab = await activeTranZactTab();
  if (tab.id !== approvedTabId) throw new Error('Approve this TranZact tab in PilotGuide.');
  return tab.id;
}

byId('connect-tab').onclick = async () => {
  ++run;
  approvedTabId = undefined;
  byId('connected-tools').hidden = true;
  const button = byId('connect-tab');
  const message = byId('connection-status');
  button.disabled = true;
  try {
    const tab = await activeTranZactTab();
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => location.origin === 'https://app.letstranzact.com' &&
        location.pathname.startsWith('/v3/') &&
        !/^\/v3\/(login|logout)(?:\/|$)/.test(location.pathname) && Boolean(document.body),
    });
    if (!result) {
      message.textContent = 'Open a signed-in TranZact page and try again.';
      return;
    }
    if ((await activeTranZactTab()).id !== tab.id) return;
    approvedTabId = tab.id;
    byId('connected-tools').hidden = false;
    button.textContent = 'Reconnect active tab';
    message.textContent = 'Connected to this TranZact tab.';
    if (guide) start(guideId);
  } catch (error) {
    const detail = String(error?.message || error)
      .replace(/https?:\/\/[^\s"']+/g, '[page URL]').slice(0, 200);
    message.textContent = error instanceof ConnectionError ? error.message :
      /cannot access|host permission|permission denied|not allowed/i.test(detail)
        ? 'PG-CONNECT-01 · Chrome blocked access to this page. ' + detail
        : 'PG-CONNECT-02 · PilotGuide could not inspect the tab. ' + detail;
  } finally {
    button.disabled = false;
  }
};

chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (tabId === toolbarTabId) return;
  ++run;
  if (approvedTabId === undefined) return;
  approvedTabId = undefined;
  byId('connected-tools').hidden = true;
  byId('connection-status').textContent = 'The active tab changed. Connect again to continue.';
});

async function page(tabId, id, command, index = null) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId }, func: inspectPage, args: [id, command, index],
  });
  return result;
}

byId('load-modules').onclick = async () => {
  const output = byId('module-status');
  const list = byId('module-links');
  list.replaceChildren();
  const button = byId('load-modules');
  button.disabled = true;
  try {
    const tabId = await currentTab();
    let entries = await page(tabId, 'purchase', 'modules');
    if (!entries.length) {
      await page(tabId, 'purchase', 'open-drawer');
      for (let attempt = 0; attempt < 5 && !entries.length; attempt += 1) {
        await delay(250);
        if (await currentTab() !== tabId) return;
        entries = await page(tabId, 'purchase', 'modules');
      }
    }
    output.textContent = entries.length
      ? 'Choose a module to open it in a new tab.'
      : 'Open All Modules in TranZact and try again. If this screen has no menu, open TranZact Home first.';
    for (const entry of entries) {
      const link = document.createElement('a');
      link.textContent = entry.label;
      link.href = new URL(entry.destination, 'https://app.letstranzact.com').href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      list.append(link);
    }
  } catch {
    output.textContent = 'Open PilotGuide from the toolbar on the current TranZact page and try again.';
  } finally {
    button.disabled = false;
  }
};

async function startAuto() {
  const token = ++run;
  const id = guideId;
  let previous;
  let attempted = false;
  let clickedAt = 0;
  let sawMatchingForm = false;
  navigationStatus('Finding your current step…');
  try {
    const tabId = await currentTab();
    while (token === run) {
      if (await currentTab() !== tabId) throw new Error('Tab changed');
      if (Date.now() < previewUntil) {
        await delay(700);
        continue;
      }
      const detected = await page(tabId, id, 'read');
      if (detected !== 5 && detected !== 6) reviewDraft = false;
      const current = detected === 5 && reviewDraft ? 6 : detected;
      if (token !== run) return;
      if (current === 5 || current === 6) sawMatchingForm = true;
      if (current === 7 && sawMatchingForm) {
        complete = true;
        step = 6;
        render();
        navigationStatus('Draft confirmed. All seven steps complete.');
        return;
      }
      if (current >= 0 && current < 7) {
        if (current !== previous) {
          await page(tabId, id, 'clear');
          if (token !== run) return;
          previous = current;
          attempted = false;
          clickedAt = 0;
          step = current;
          render();
          navigationStatus(current < 4 ? 'Following the TranZact navigation…' : [
            'Choose the buyer or supplier to continue.',
            'Add an item with a quantity greater than zero. Remove any unused rows before continuing.',
            'Review the document and choose Save Draft to complete the guide.',
          ][current - 4]);
        }
        if (current < 4 && !attempted) {
          attempted = true;
          const found = await page(tabId, id, 'preview', current);
          await delay(620);
          if (token !== run) return;
          if (await currentTab() !== tabId) throw new Error('Tab changed');
          if (token !== run) return;
          let clicked = found && await page(tabId, id, 'click', current);
          if (!clicked && (current === 0 || current === 1) && token === run) clicked = await page(tabId, id, 'open-module', current);
          if (!clicked) {
            if (token === run) navigationStatus('PG-NAV-02 · PilotGuide could not click ' + guide.steps[current].label + '. Click that control in TranZact to continue.');
          } else if (token === run) {
            clickedAt = Date.now();
            navigationStatus('Click sent. Checking whether TranZact moved to the next step…');
          }
        } else if (clickedAt && Date.now() - clickedAt > 2400) {
          clickedAt = 0;
          if ((current === 0 || current === 1) && await page(tabId, id, 'open-module', current)) {
            navigationStatus('Opening the Sales & Purchase list…');
            await delay(700);
            continue;
          }
          navigationStatus('PG-NAV-03 · TranZact stayed on ' + guide.steps[current].label + '. Click the highlighted control once to continue.');
          await page(tabId, id, 'track', current);
        } else {
          await page(tabId, id, 'track', current);
        }
      } else if (current >= 7) {
        navigationStatus('A draft is already open. Start a new guide from Sales & Purchase.');
      } else {
        navigationStatus('PG-NAV-01 · This screen has no recognized guide entry. Open Sales & Purchase or TranZact Home.');
      }
      await delay(700);
    }
  } catch {
    if (token === run) navigationStatus('PG-NAV-04 · Auto paused. Check this tab’s connection or reconnect to resume.');
  }
}

byId('mode').onchange = async () => {
  if (!guide) return;
  render();
  if (byId('mode').checked) {
    if (!complete) startAuto();
    return;
  }
  ++run;
  navigationStatus('Manual mode. Use Back, Next or Show me.');
  try { await page(await currentTab(), guideId, 'clear'); } catch { /* No marker to clear. */ }
};

byId('point').onclick = async () => {
  try {
    const tabId = await currentTab();
    const selectedStep = step;
    const found = await page(tabId, guideId, 'show', selectedStep);
    if (found) {
      navigationStatus('');
      return;
    }
    const actualStep = await page(tabId, guideId, 'read');
    if (selectedStep === 1 && actualStep === 0) {
      await page(tabId, guideId, 'show', 0);
      navigationStatus('Open All Modules first. Then click Show me again to locate Sales & Purchase.');
    } else if (selectedStep === 1 && actualStep >= 2 && actualStep < 7) {
      navigationStatus('Sales & Purchase is already open. In Manual mode, go to the next step or switch to Auto to sync with this screen.');
    } else if (selectedStep === 2 && actualStep === 2) {
      navigationStatus('Use the orange + Create Document button at the top right of Sales & Purchase.');
    } else {
      navigationStatus(selectedStep >= 5
        ? 'Use Show item entry or Show Save Draft to locate the form controls directly.'
        : 'This control is missing or ambiguous on the current screen. Check the previous step.');
    }
  } catch {
    navigationStatus('Open the toolbar popup again on the current TranZact tab to grant access.');
  }
};

for (const [id, index, label] of [
  ['show-item', 5, 'Add item manually'],
  ['show-save', 6, 'Save Draft'],
]) {
  byId(id).onclick = async () => {
    previewUntil = Date.now() + 7000;
    try {
      const found = await page(await currentTab(), guideId, id, index);
      if (found) {
        reviewDraft = index === 6;
        step = index;
        render();
      }
      navigationStatus(found
        ? index === 6 ? 'Save Draft is in the bottom action bar. Check every item has a positive quantity before saving.'
          : 'Add item manually is below the Items grid.'
        : 'PilotGuide could not locate ' + label + ' on this form. ' +
          (index === 6 ? 'Look in the bottom-right action bar.' : 'Look directly below the Items grid, above Extra charges.'));
    } catch {
      navigationStatus('Reconnect the TranZact tab and try again.');
    }
  };
}

byId('speak').onclick = () => {
  const locale = byId('locale').value;
  const voice = speechSynthesis.getVoices().find((entry) => entry.localService && entry.lang.toLowerCase().startsWith(locale.split('-')[0]));
  if (!voice) {
    status('No local voice for this language is available. The instruction is shown above.');
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(guide.steps[step][locale.split('-')[0]]);
  utterance.voice = voice;
  utterance.lang = locale;
  speechSynthesis.speak(utterance);
};

byId('connect').onclick = async () => {
  try {
    if (!await chrome.permissions.request({ origins })) return;
    const health = await request('/health');
    connected = health.routing;
    byId('mic').hidden = !health.transcription;
    status('Local service connected. AI routing: ' + (health.routing ? 'on' : 'off') + '. Transcription: ' + (health.transcription ? 'on' : 'off') + '.');
  } catch {
    status('Start the PilotGuide local service and try again.');
  }
};

byId('mic').onclick = async () => {
  if (recording?.state === 'recording') {
    recording.stop();
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recording = recorder;
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 15000);
    recorder.onstop = async () => {
      clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      byId('mic').textContent = 'Record question';
      byId('mic').disabled = true;
      try {
        const language = byId('locale').value.split('-')[0];
        const result = await request('/api/transcribe?language=' + language, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: new Blob(chunks, { type: 'audio/webm' }) });
        byId('question').value = result.transcript.slice(0, 300);
        status(result.transcript ? 'Review the transcript, then select Find guide.' : 'No speech detected.');
      } catch {
        status('Transcription failed. You can type the question.');
      } finally {
        byId('mic').disabled = false;
      }
    };
    recorder.start();
    byId('mic').textContent = 'Stop recording';
    status('Recording for up to 15 seconds…');
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    status('Microphone unavailable. You can type the question.');
  }
};
