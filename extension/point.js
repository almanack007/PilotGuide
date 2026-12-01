export function inspectPage(guide, command, index) {
  const markerId = 'pilotguide-pointer';
  if (command === 'clear') {
    document.getElementById(markerId)?.remove();
    return null;
  }
  const normalize = (text) => (text || '')
    .replace(/[\uE000-\uF8FF\u{F0000}-\u{FFFFD}]/gu, '')
    .replace(/^\s*[+＋]\s*/, '')
    .replace(/(?:\s*(?:[>›»❯〉→]|chevron_right|keyboard_arrow_right))+\s*$/i, '')
    .trim().replace(/\s+/g, ' ').toLowerCase();
  const visible = (el) => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
  const semantic = 'button,a,[role=button],[role=menuitem],[role=combobox],label';
  function control(label, root = document) {
    const key = normalize(label);
    const controls = [...root.querySelectorAll(semantic)].filter((el) => visible(el) &&
      [el.getAttribute('aria-label'), el.innerText, el.textContent].some((text) => normalize(text) === key));
    if (controls.length === 1) return controls[0];
    if (controls.length > 1) return null;
    const leaves = [...root.querySelectorAll('span,div')].filter((el) =>
      !el.children.length && visible(el) && normalize(el.textContent) === key);
    const targets = [...new Set(leaves.map((el) => el.closest(semantic) || el))];
    return targets.length === 1 ? targets[0] : null;
  }
  function clickControl(target) {
    if (!target || target.closest(':disabled,[aria-disabled=true],[inert]')) return false;
    const box = target.getBoundingClientRect();
    const clientX = box.left + box.width / 2;
    const clientY = box.top + box.height / 2;
    const hit = document.elementFromPoint(clientX, clientY);
    if (!hit || !(target === hit || target.contains(hit))) return false;
    const event = { bubbles: true, composed: true, cancelable: true, clientX, clientY, button: 0 };
    const pointer = { ...event, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    if (hit.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }))) {
      hit.dispatchEvent(new MouseEvent('mousedown', { ...event, buttons: 1 }));
    }
    hit.dispatchEvent(new PointerEvent('pointerup', pointer));
    hit.dispatchEvent(new MouseEvent('mouseup', event));
    if (hit.isConnected) hit.dispatchEvent(new PointerEvent('click', { ...pointer, detail: 1 }));
    return true;
  }

  function moduleLinks() {
    const internal = [...document.querySelectorAll('a[href]')].filter((link) =>
      visible(link) && link.origin === location.origin && /^\/v3\/(?!login(?:\/|$)|logout(?:\/|$))/.test(link.pathname));
    const anchors = new Set(internal);
    for (const link of internal) {
      if (normalize(link.innerText) !== 'home' || !/^\/v3\/home\/?$/.test(link.pathname)) continue;
      for (let parent = link.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const links = [...parent.querySelectorAll('a[href]')].filter((entry) =>
          anchors.has(entry) && normalize(entry.innerText));
        if (links.some((entry) => entry !== link) && !parent.querySelector('main,[role=main]')) return links;
      }
    }
    return [];
  }
  if (command === 'modules' || command === 'open-drawer') {
    const links = moduleLinks();
    if (command === 'modules') {
      return links.map((link) => ({ label: link.innerText.trim().replace(/\s+/g, ' '), destination: link.pathname + link.search }));
    }
    return links.length > 0 || clickControl(control('ALL MODULES'));
  }

  function formButtons(label, root = document) {
    const key = normalize(label);
    return [...root.querySelectorAll('button,[role=button],a')].filter((button) =>
      visible(button) && !button.closest('[aria-hidden=true],[inert]') &&
      [button.getAttribute('aria-label'), button.innerText, button.textContent,
        ...[...button.querySelectorAll('span,div')].filter((child) => !child.children.length)
          .map((child) => child.textContent)].some((name) => normalize(name) === key));
  }

  function draftFooterButton() {
    const drafts = formButtons('Save Draft');
    const send = new Set(formButtons('Save and Send'));
    const footerDrafts = drafts.filter((draft) => {
      let parent = draft.parentElement;
      // Save Draft and Save and Send are neighbors in the document action bar.
      for (let level = 0; parent && parent !== document.body && level < 4; level += 1, parent = parent.parentElement) {
        if ([...send].some((button) => parent.contains(button))) return true;
      }
      return false;
    });
    const matching = footerDrafts.length ? footerDrafts : drafts;
    return matching.length === 1 ? matching[0] : null;
  }

  const sale = guide === 'sales';
  const title = sale ? 'Order Confirmation' : 'Purchase Order';
  const party = sale ? 'Buyer' : 'Supplier';
  const kind = sale ? 'oc' : 'po';
  const labels = ['ALL MODULES', 'Sales & Purchase', 'Create Document', title, 'Select ' + party, '+ Add item manually', 'Save Draft'];
  function createDocumentButton() {
    const label = 'create document';
    const buttons = [...document.querySelectorAll('button,[role=button]')].filter((button) => {
      if (!visible(button) || button.closest('[aria-hidden=true],[inert]')) return false;
      if ([button.getAttribute('aria-label'), button.getAttribute('title'), button.innerText, button.textContent]
        .some((text) => normalize(text) === label)) return true;
      return [...button.querySelectorAll('span,div')].some((child) =>
        !child.children.length && visible(child) && normalize(child.textContent) === label);
    });
    const popupButtons = buttons.filter((button) =>
      ['true', 'menu', 'listbox'].includes(button.getAttribute('aria-haspopup')));
    const candidates = popupButtons.length ? popupButtons : buttons;
    return candidates.length === 1 ? candidates[0] : null;
  }
  // TranZact uses a popup menu for document choices. Prefer its action over
  // identically named labels elsewhere on the page.
  function documentChoice() {
    const menus = [...document.querySelectorAll('[role=menu], .p-menu, .p-tieredmenu')].filter(visible);
    const choices = [...new Set(menus.map((menu) => control(title, menu)).filter(Boolean))];
    if (choices.length === 1) return choices[0];
    return choices.length ? null : control(title);
  }
  const path = location.pathname.replace(/\/?$/, '/');
  const query = new URLSearchParams(location.search);
  function salesModuleLink() {
    const destination = '/v3/documents/';
    const links = [...document.querySelectorAll('a[href]')].filter((link) => {
      if (!visible(link)) return false;
      if (link.origin !== location.origin || link.pathname.replace(/\/?$/, '/') !== destination) return false;
      return [link.innerText, link.textContent, link.getAttribute('aria-label')].some((text) =>
        normalize(text) === 'sales & purchase') ||
        [...link.querySelectorAll('span,div')].some((child) =>
          !child.children.length && visible(child) && normalize(child.textContent) === 'sales & purchase');
    });
    if (links.length) return links.length === 1 ? links[0] : null;

    // On some TranZact layouts a drawer row is a client-side action without an href.
    const rows = [...document.querySelectorAll('a,[role=menuitem],button,[role=button]')].filter((row) => {
      if (!visible(row) || (row.hasAttribute('href') && row.getAttribute('href') !== '#')) return false;
      if (![row.innerText, row.getAttribute('aria-label')].some((text) => normalize(text) === 'sales & purchase')) return false;
      for (let parent = row.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const names = normalize(parent.innerText);
        if (names.includes('lead management') && names.includes('inventory') && names.includes('production')) return true;
      }
      return false;
    });
    return rows.length === 1 ? rows[0] : null;
  }
  let current = -1;
  let itemTarget;
  let addItem;
  let saveDraft;
  const text = document.body.innerText;
  if (path === '/v3/documents/view_document/' && query.get('doc_type') === (sale ? '4' : '1')
    && new RegExp('\\b' + (sale ? 'OC' : 'PO') + '[- ]?\\d+\\s+(?:Training\\s+)?Draft\\b', 'i').test(text)) {
    current = 7;
  } else if (path === '/v3/documents/create/' && query.get('doc_type') === kind) {
    current = 5;
    const itemSection = document.querySelector('#doc-create-items,[data-testid="doc-create-items"]');
    const sectionButtons = itemSection ? formButtons(labels[5], itemSection) : [];
    const itemButtons = sectionButtons.length ? sectionButtons : formButtons(labels[5]);
    addItem = itemButtons.length === 1 ? itemButtons[0] : null;
    saveDraft = draftFooterButton();
    const addSelected = control('Add all above items');
    const items = itemSection || addItem?.closest('section') || document;
    if (addSelected) {
      itemTarget = addSelected;
    } else {
      const quantityLabel = (value) => /^(qty|quantity)(?:\s*[*↻⟳])*$/.test(normalize(value));
      const header = [...items.querySelectorAll('thead th, [role=columnheader]')].find((cell) =>
        [cell.getAttribute('aria-label'), cell.innerText, cell.textContent,
          ...[...cell.querySelectorAll('span,div')].map((child) => child.textContent)].some(quantityLabel));
      const ariaIndex = Number(header?.getAttribute('aria-colindex'));
      const column = ariaIndex > 0 ? ariaIndex - 1 : header?.cellIndex ??
        (header ? [...header.parentElement.children].indexOf(header) : -1);
      const rows = [...items.querySelectorAll('tbody tr, [role=row]')];
      const fields = rows.map((row) => {
        const explicit = [...row.querySelectorAll('input, [role=spinbutton]')].find((input) =>
          [input.getAttribute('aria-label'), input.getAttribute('placeholder')].some(quantityLabel));
        if (explicit) return explicit;
        if (column < 0) return null;
        const cells = row.cells || row.querySelectorAll('[role=cell], [role=gridcell]');
        const cell = [...cells].find((entry) => Number(entry.getAttribute('aria-colindex')) === column + 1) || cells[column];
        return cell?.querySelector('input, [role=spinbutton]');
      }).filter((field) => field && visible(field));
      itemTarget = fields.find((field) =>
        !(Number(String(field.value ?? field.getAttribute('aria-valuenow') ?? '').replace(/,/g, '')) > 0));
      if (fields.length && !itemTarget && saveDraft) current = 6;
    }
  } else if (path === '/v3/documents/' && text.includes('Please Add/Select ' + party)) {
    current = 4;
  } else if (path === '/v3/documents/' && (createDocumentButton() || query.get('section') === 'transactions')) {
    current = documentChoice() ? 3 : 2;
  } else if (path.startsWith('/v3/') && !/^\/v3\/(?:login|logout)(?:\/|$)/.test(path) &&
    !path.split('/').some((part) => /^(create|edit|amend|new)(?:[_-]|$)/i.test(part))) {
    if (salesModuleLink()) current = 1;
    else if (control('ALL MODULES')) current = 0;
  }
  if (command === 'read') return current === 7 && query.get('created') !== '1' && !text.includes('Draft saved successfully') ? 8 : current;

  // Only recover from a recognized navigation state. TranZact enforces access to the route.
  if (command === 'open-module') {
    if (index !== current || (current !== 0 && current !== 1)) return false;
    const entry = current === 1 ? salesModuleLink() : control('ALL MODULES');
    if (!entry || entry.closest(':disabled,[aria-disabled=true],[inert]')) return false;
    location.assign('/v3/documents/');
    return true;
  }

  // A queued navigation must still match the live state and a known, non-writing step.
  if (command === 'click' && (index !== current || index < 0 || index > 3)) return false;
  const target = command === 'show-item' ? addItem :
    command === 'show-save' ? saveDraft :
      index === 1 ? salesModuleLink() : index === 2 ? createDocumentButton() : index === 3 ? documentChoice() :
        index === 5 ? itemTarget || addItem : index === 6 ? saveDraft : control(labels[index]);
  if (!target || target.closest('[inert]')) return false;
  if (command === 'click') return clickControl(target);

  const auto = command === 'preview' || command === 'track';
  const previousMarker = document.getElementById(markerId);
  if (auto && previousMarker?.dataset.step === String(index) &&
    previousMarker.pilotGuideTarget === target) {
    previousMarker.dataset.expires = String(Date.now() + 3000);
    return true;
  }
  previousMarker?.remove();
  const itemEntry = target === addItem;
  const footer = target === saveDraft;
  const bounds = target.getBoundingClientRect();
  const inView = bounds.top >= 0 && bounds.left >= 0 &&
    bounds.bottom <= window.innerHeight && bounds.right <= window.innerWidth;
  if (!inView || itemEntry) {
    target.scrollIntoView({ block: itemEntry ? 'center' : 'nearest', inline: 'nearest' });
  }
  const marker = document.createElement('div');
  marker.id = markerId;
  marker.dataset.step = String(index);
  marker.dataset.expires = String(Date.now() + (auto ? 3000 : 7000));
  marker.pilotGuideTarget = target;
  marker.setAttribute('aria-hidden', 'true');
  Object.assign(marker.style, { position: 'fixed', zIndex: '2147483647', pointerEvents: 'none', border: '3px solid #00a679', borderRadius: '7px', boxShadow: '0 0 0 3px white', boxSizing: 'border-box', background: '#00a67922' });
  const cursor = document.createElement('span');
  cursor.textContent = footer ? '↓' : '➤';
  Object.assign(cursor.style, { position: 'absolute', right: '-18px', top: '-18px', color: '#00795c', background: 'white', borderRadius: '50%', font: 'bold 22px system-ui', padding: '0 4px', transform: footer ? 'none' : 'rotate(145deg)' });
  marker.append(cursor);
  document.documentElement.append(marker);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reducedMotion) cursor.animate([{ translate: '40px 24px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 450 });
  const pulse = () => {
    if (!marker.isConnected || reducedMotion) return;
    marker.animate([{ boxShadow: '0 0 0 3px #00a679aa' }, { boxShadow: '0 0 0 15px #00a67900' }], { duration: 460 });
  };
  target.addEventListener('click', pulse, { once: true });
  function draw() {
    if (!marker.isConnected || !target.isConnected || Date.now() >= Number(marker.dataset.expires)) {
      marker.remove();
      target.removeEventListener('click', pulse);
      return;
    }
    const box = target.getBoundingClientRect();
    Object.assign(marker.style, { left: box.left - 3 + 'px', top: box.top - 3 + 'px', width: box.width + 6 + 'px', height: box.height + 6 + 'px' });
    requestAnimationFrame(draw);
  }
  draw();
  return true;
}
