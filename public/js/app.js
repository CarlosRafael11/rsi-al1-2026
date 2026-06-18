import { api, authStore, downloadFile } from './api.js';

const CATEGORIES = ['Alimentação', 'Higiene', 'Roupa', 'Medicamentos', 'Material Escolar', 'Brinquedos', 'Equipamento', 'Outros'];
const UNITS = ['Unidade', 'Caixa', 'Pacote', 'Quilograma', 'Litro', 'Par', 'Conjunto'];
const CONDITIONS = ['Novo', 'Bom', 'Usado', 'Danificado', 'Expirado'];
const PRIORITIES = ['Baixa', 'Normal', 'Alta', 'Urgente'];
const REQUEST_STATUSES = ['Pendente', 'Aprovado', 'Em preparação', 'Entregue', 'Rejeitado'];

const state = {
  user: null,
  currentPage: 'dashboard',
  products: { page: 1, pageSize: 15, meta: null, rows: [] },
  requests: { page: 1, pageSize: 15, meta: null, rows: [] },
  movements: { page: 1, pageSize: 20, meta: null, rows: [] },
  users: { page: 1, pageSize: 15, meta: null, rows: [] },
  productOptions: [],
  roles: [],
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const formatDate = (value, includeTime = false) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-PT', includeTime
    ? { dateStyle: 'short', timeStyle: 'short' }
    : { dateStyle: 'short' }).format(date);
};

const toDateInput = (value) => (value ? String(value).slice(0, 10) : '');
const toDateTimeInput = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const roleName = () => state.user?.role?.name || '';
const isManager = () => roleName() === 'Gestor';
const canEdit = () => ['Gestor', 'Operador'].includes(roleName());

const debounce = (fn, wait = 320) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
};

function toast(title, message = '', type = 'success') {
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.innerHTML = `<div><strong>${escapeHtml(title)}</strong>${message ? `<p>${escapeHtml(message)}</p>` : ''}</div>`;
  $('#toastRegion').appendChild(item);
  setTimeout(() => item.remove(), 4300);
}

function showFormError(id, message) {
  const element = $(id);
  element.textContent = message || '';
  element.classList.toggle('hidden', !message);
}

function setButtonLoading(button, loading, label = 'A guardar…') {
  if (!button) return;
  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = label;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function badge(text, kind = 'neutral') {
  return `<span class="badge badge-${kind}">${escapeHtml(text)}</span>`;
}

function statusBadge(status) {
  const map = {
    Pendente: 'warning',
    Aprovado: 'accent',
    'Em preparação': 'accent',
    Entregue: 'success',
    Rejeitado: 'danger',
  };
  return badge(status || '—', map[status] || 'neutral');
}

function priorityBadge(priority) {
  const map = { Baixa: 'neutral', Normal: 'accent', Alta: 'warning', Urgente: 'danger' };
  return badge(priority || '—', map[priority] || 'neutral');
}

function stockBadge(product) {
  return badge(product.stockStatus || '—', product.stockStatus === 'Baixo' ? 'danger' : 'success');
}

function expiryBadge(product) {
  const status = product.expiryStatus || 'Sem validade';
  const map = { Expirado: 'danger', 'A expirar': 'warning', Válido: 'success', 'Sem validade': 'neutral' };
  return badge(status, map[status] || 'neutral');
}

function fillSelect(select, values, placeholder = null) {
  const selected = select.value;
  select.innerHTML = placeholder !== null ? `<option value="">${escapeHtml(placeholder)}</option>` : '';
  values.forEach((value) => {
    const option = document.createElement('option');
    if (typeof value === 'object') {
      option.value = value.value;
      option.textContent = value.label;
    } else {
      option.value = value;
      option.textContent = value;
    }
    select.appendChild(option);
  });
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}

function applyRoleVisibility() {
  $$('.manager-only').forEach((element) => element.classList.toggle('hidden', !isManager()));
  $$('.editor-only').forEach((element) => element.classList.toggle('hidden', !canEdit()));
}

function updateUserUI() {
  const displayName = state.user?.fullName || state.user?.username || 'Utilizador';
  $('#sidebarUserName').textContent = displayName;
  $('#sidebarUserRole').textContent = roleName() || 'Sem perfil';
  $('#userAvatar').textContent = displayName.charAt(0).toUpperCase();
  applyRoleVisibility();
}

function setAuthView(authenticated) {
  $('#loginView').classList.toggle('hidden', authenticated);
  $('#appView').classList.toggle('hidden', !authenticated);
}

function clearSession(showMessage = false) {
  authStore.clear();
  state.user = null;
  setAuthView(false);
  $('#loginForm').reset();
  if (showMessage) toast('Sessão terminada', 'Inicie sessão novamente.', 'info');
}

function handleApiError(error, fallback = 'Não foi possível concluir a operação.') {
  if (error?.status === 401) {
    clearSession(true);
    return;
  }
  toast('Erro', error?.message || fallback, 'error');
}

const pageTitles = {
  dashboard: ['Visão geral', 'Dashboard'],
  products: ['Inventário', 'Produtos'],
  requests: ['Apoio humanitário', 'Pedidos de apoio'],
  movements: ['Auditoria', 'Movimentos de stock'],
  users: ['Segurança', 'Utilizadores e perfis'],
};

async function navigate(page, options = {}) {
  if (page === 'users' && !isManager()) page = 'dashboard';
  state.currentPage = page;
  $$('.page').forEach((element) => element.classList.toggle('active', element.id === `page-${page}`));
  $$('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.page === page));
  const [eyebrow, title] = pageTitles[page] || ['', ''];
  $('#pageEyebrow').textContent = eyebrow;
  $('#pageTitle').textContent = title;
  $('#sidebar').classList.remove('open');

  if (page === 'dashboard') await loadDashboard();
  if (page === 'products') {
    if (options.stock) $('#productStockFilter').value = options.stock;
    await loadProducts();
  }
  if (page === 'requests') await loadRequests();
  if (page === 'movements') await loadMovements();
  if (page === 'users' && isManager()) await loadUsers();
}

async function login(event) {
  event.preventDefault();
  const button = $('#loginButton');
  showFormError('#loginError', '');
  setButtonLoading(button, true, 'A entrar…');
  try {
    const response = await api('/api/auth/local', {
      method: 'POST',
      body: JSON.stringify({
        identifier: $('#loginIdentifier').value.trim(),
        password: $('#loginPassword').value,
      }),
    });
    authStore.token = response.jwt;
    await initializeAuthenticatedApp();
  } catch (error) {
    authStore.clear();
    showFormError('#loginError', error?.message || 'Credenciais inválidas.');
  } finally {
    setButtonLoading(button, false);
  }
}

async function initializeAuthenticatedApp() {
  const response = await api('/api/inventory/me');
  state.user = response.data;
  setAuthView(true);
  updateUserUI();
  $('#currentDate').textContent = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'full' }).format(new Date());
  if (isManager()) await loadRoles();
  await navigate('dashboard');
}

async function loadDashboard() {
  try {
    const response = await api('/api/inventory/dashboard');
    const data = response.data;
    $('#metricProducts').textContent = data.totals.products;
    $('#metricUnits').textContent = data.totals.units;
    $('#metricLowStock').textContent = data.totals.lowStock;
    $('#metricExpired').textContent = data.totals.expired;
    $('#metricPending').textContent = data.totals.pendingRequests;
    renderCategoryChart(data.byCategory);
    renderRequestStatusChart(data.requestsByStatus);
    renderDashboardLists(data);
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar o dashboard.');
  }
}

function renderCategoryChart(values) {
  const container = $('#categoryChart');
  const entries = Object.entries(values || {}).filter(([, value]) => Number(value) > 0);
  if (!entries.length) {
    container.className = 'bar-chart empty-state';
    container.textContent = 'Sem dados para apresentar.';
    return;
  }
  const max = Math.max(...entries.map(([, value]) => Number(value)));
  container.className = 'bar-chart';
  container.innerHTML = entries
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([label, value]) => `
      <div class="bar-row">
        <span title="${escapeHtml(label)}">${escapeHtml(label)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3, (Number(value) / max) * 100)}%"></div></div>
        <span class="bar-value">${Number(value)}</span>
      </div>`)
    .join('');
}

function renderRequestStatusChart(values) {
  const container = $('#requestStatusChart');
  const total = Object.values(values || {}).reduce((sum, value) => sum + Number(value || 0), 0);
  if (!total) {
    container.className = 'status-chart empty-state';
    container.textContent = 'Sem pedidos registados.';
    return;
  }
  container.className = 'status-chart';
  container.innerHTML = REQUEST_STATUSES.map((status) => `
    <div class="status-row"><span>${statusBadge(status)}</span><strong>${Number(values?.[status] || 0)}</strong></div>`).join('');
}

function compactItem(title, subtitle, side) {
  return `<div class="compact-item"><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(subtitle)}</small></div>${side}</div>`;
}

function renderDashboardLists(data) {
  const low = data.alerts?.lowStock || [];
  const lowContainer = $('#lowStockList');
  lowContainer.className = `compact-list${low.length ? '' : ' empty-state'}`;
  lowContainer.innerHTML = low.length
    ? low.map((product) => compactItem(product.name, `${product.location} · mín. ${product.minimumStock}`, badge(`${product.quantity} ${product.unit}`, 'danger'))).join('')
    : 'Sem alertas de stock.';

  const expiry = [...(data.alerts?.expired || []), ...(data.alerts?.expiringSoon || [])].slice(0, 10);
  const expiryContainer = $('#expiryList');
  expiryContainer.className = `compact-list${expiry.length ? '' : ' empty-state'}`;
  expiryContainer.innerHTML = expiry.length
    ? expiry.map((product) => compactItem(product.name, `Validade: ${formatDate(product.expireDate)}`, expiryBadge(product))).join('')
    : 'Sem alertas de validade.';

  const movements = data.recentMovements || [];
  const movementContainer = $('#recentMovementList');
  movementContainer.className = `compact-list${movements.length ? '' : ' empty-state'}`;
  movementContainer.innerHTML = movements.length
    ? movements.map((movement) => compactItem(
        movement.product?.name || 'Produto removido',
        `${movement.movementType} · ${formatDate(movement.movementDate, true)}`,
        badge(`${movement.movementType === 'Saída' ? '−' : '+'}${movement.quantity}`, movement.movementType === 'Saída' ? 'warning' : 'success')
      )).join('')
    : 'Sem movimentos registados.';
}

function buildQuery(params) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value));
  });
  return query.toString();
}

async function loadProductOptions(force = false) {
  if (state.productOptions.length && !force) return;
  const products = [];
  let page = 1;
  let pageCount = 1;
  do {
    const response = await api(`/api/inventory/products?page=${page}&pageSize=100`);
    products.push(...(response.data || []));
    pageCount = response.meta?.pageCount || 1;
    page += 1;
  } while (page <= pageCount);
  state.productOptions = products;
}

async function loadProducts() {
  const params = {
    page: state.products.page,
    pageSize: state.products.pageSize,
    search: $('#productSearch').value.trim(),
    category: $('#productCategoryFilter').value,
    stock: $('#productStockFilter').value,
  };
  try {
    const response = await api(`/api/inventory/products?${buildQuery(params)}`);
    state.products.rows = response.data;
    state.products.meta = response.meta;
    renderProducts();
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar os produtos.');
  }
}

function renderProducts() {
  const tbody = $('#productsTableBody');
  const rows = state.products.rows;
  tbody.innerHTML = rows.map((product) => {
    const actions = [
      canEdit() ? `<button class="table-action primary" data-product-action="edit" data-id="${product.id}">Editar</button>` : '',
      canEdit() ? `<button class="table-action" data-product-action="stock" data-id="${product.id}">Stock</button>` : '',
      isManager() ? `<button class="table-action danger" data-product-action="delete" data-id="${product.id}">Eliminar</button>` : '',
    ].join('');
    return `<tr>
      <td><strong>${escapeHtml(product.sku)}</strong></td>
      <td><div class="cell-title"><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.donor || 'Sem doador')}</small></div></td>
      <td>${escapeHtml(product.category)}</td>
      <td><div class="cell-title"><strong class="stock-number">${product.quantity} ${escapeHtml(product.unit)}</strong><small>Mínimo: ${product.minimumStock}</small></div></td>
      <td>${escapeHtml(product.location)}</td>
      <td><div class="cell-title"><strong>${formatDate(product.expireDate)}</strong><small>${expiryBadge(product)}</small></div></td>
      <td>${stockBadge(product)}</td>
      <td><div class="table-actions">${actions || '—'}</div></td>
    </tr>`;
  }).join('');
  $('#productsEmpty').classList.toggle('hidden', rows.length > 0);
  renderPagination('products');
}

async function openProductDialog(product = null) {
  $('#productForm').reset();
  showFormError('#productFormError', '');
  $('#productId').value = product?.id || '';
  $('#productDialogTitle').textContent = product ? 'Editar produto' : 'Novo produto';
  $('#productName').value = product?.name || '';
  $('#productSku').value = product?.sku || '';
  $('#productBarcode').value = product?.barcode || '';
  $('#productCategory').value = product?.category || CATEGORIES[0];
  $('#productUnit').value = product?.unit || 'Unidade';
  $('#productQuantity').value = product?.quantity ?? 0;
  $('#productMinimumStock').value = product?.minimumStock ?? 0;
  $('#productLocation').value = product?.location || '';
  $('#productCondition').value = product?.condition || 'Novo';
  $('#productReceivedDate').value = toDateInput(product?.receivedDate);
  $('#productExpireDate').value = toDateInput(product?.expireDate);
  $('#productDonor').value = product?.donor || '';
  $('#productNotes').value = product?.notes || '';
  $('#productActive').checked = product?.active ?? true;
  $('#initialQuantityLabel').classList.toggle('hidden', Boolean(product));
  $('#productActiveLabel').classList.toggle('hidden', !product);
  $('#productDialog').showModal();
}

async function saveProduct(event) {
  event.preventDefault();
  const id = Number($('#productId').value || 0);
  const button = $('#saveProductButton');
  showFormError('#productFormError', '');
  const payload = {
    name: $('#productName').value,
    sku: $('#productSku').value,
    barcode: $('#productBarcode').value,
    category: $('#productCategory').value,
    unit: $('#productUnit').value,
    minimumStock: Number($('#productMinimumStock').value),
    location: $('#productLocation').value,
    condition: $('#productCondition').value,
    receivedDate: $('#productReceivedDate').value,
    expireDate: $('#productExpireDate').value,
    donor: $('#productDonor').value,
    notes: $('#productNotes').value,
    active: $('#productActive').checked,
  };
  if (!id) payload.quantity = Number($('#productQuantity').value);

  setButtonLoading(button, true);
  try {
    await api(id ? `/api/inventory/products/${id}` : '/api/inventory/products', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    $('#productDialog').close();
    state.productOptions = [];
    toast(id ? 'Produto atualizado' : 'Produto criado', 'Os dados foram guardados com sucesso.');
    await Promise.all([loadProducts(), loadDashboard()]);
  } catch (error) {
    if (error?.status === 401) return handleApiError(error);
    showFormError('#productFormError', error?.message || 'Não foi possível guardar o produto.');
  } finally {
    setButtonLoading(button, false);
  }
}

function openStockDialog(product) {
  $('#stockForm').reset();
  showFormError('#stockFormError', '');
  $('#stockProductId').value = product.id;
  $('#stockDialogTitle').textContent = `Ajustar stock — ${product.name}`;
  $('#stockCurrentInfo').textContent = `Stock atual: ${product.quantity} ${product.unit}. Stock mínimo: ${product.minimumStock}.`;
  $('#stockMode').value = 'add';
  $('#stockQuantity').value = 1;
  $('#stockDialog').showModal();
}

async function saveStock(event) {
  event.preventDefault();
  const id = Number($('#stockProductId').value);
  const button = $('#saveStockButton');
  showFormError('#stockFormError', '');
  setButtonLoading(button, true, 'A registar…');
  try {
    const response = await api(`/api/inventory/products/${id}/stock`, {
      method: 'POST',
      body: JSON.stringify({
        mode: $('#stockMode').value,
        quantity: Number($('#stockQuantity').value),
        reason: $('#stockReason').value,
      }),
    });
    $('#stockDialog').close();
    state.productOptions = [];
    toast('Stock atualizado', response.message || 'Movimento registado.');
    await Promise.all([loadProducts(), loadDashboard()]);
  } catch (error) {
    if (error?.status === 401) return handleApiError(error);
    showFormError('#stockFormError', error?.message || 'Não foi possível atualizar o stock.');
  } finally {
    setButtonLoading(button, false);
  }
}

async function deleteProduct(product) {
  if (!confirm(`Eliminar o produto “${product.name}”? Se existir histórico, será apenas desativado.`)) return;
  try {
    const response = await api(`/api/inventory/products/${product.id}`, { method: 'DELETE' });
    state.productOptions = [];
    toast('Produto processado', response.message || 'Operação concluída.');
    await Promise.all([loadProducts(), loadDashboard()]);
  } catch (error) {
    handleApiError(error, 'Não foi possível eliminar o produto.');
  }
}

async function loadRequests() {
  const params = {
    page: state.requests.page,
    pageSize: state.requests.pageSize,
    search: $('#requestSearch').value.trim(),
    status: $('#requestStatusFilter').value,
    priority: $('#requestPriorityFilter').value,
  };
  try {
    const response = await api(`/api/inventory/requests?${buildQuery(params)}`);
    state.requests.rows = response.data;
    state.requests.meta = response.meta;
    renderRequests();
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar os pedidos.');
  }
}

function requestItemsSummary(items) {
  if (!items?.length) return 'Sem itens';
  const first = items.slice(0, 2).map((item) => `${item.product?.name || 'Produto'} ×${item.quantity}`).join(', ');
  return items.length > 2 ? `${first} +${items.length - 2}` : first;
}

function renderRequests() {
  const tbody = $('#requestsTableBody');
  const rows = state.requests.rows;
  tbody.innerHTML = rows.map((request) => {
    const canModify = canEdit() && request.requestStatus !== 'Entregue';
    const canDeliver = canEdit() && !['Entregue', 'Rejeitado'].includes(request.requestStatus);
    const actions = [
      canModify ? `<button class="table-action primary" data-request-action="edit" data-id="${request.id}">Editar</button>` : '',
      canDeliver ? `<button class="table-action" data-request-action="deliver" data-id="${request.id}">Entregar</button>` : '',
      isManager() && request.requestStatus !== 'Entregue' ? `<button class="table-action danger" data-request-action="delete" data-id="${request.id}">Eliminar</button>` : '',
    ].join('');
    return `<tr>
      <td><strong>${escapeHtml(request.reference)}</strong></td>
      <td><div class="cell-title"><strong>${escapeHtml(request.beneficiaryName)}</strong><small>${escapeHtml(request.beneficiaryContact || 'Sem contacto')}</small></div></td>
      <td>${formatDate(request.requestedAt, true)}</td>
      <td>${priorityBadge(request.priority)}</td>
      <td title="${escapeHtml(requestItemsSummary(request.items))}">${escapeHtml(requestItemsSummary(request.items))}</td>
      <td>${statusBadge(request.requestStatus)}</td>
      <td><div class="table-actions">${actions || '—'}</div></td>
    </tr>`;
  }).join('');
  $('#requestsEmpty').classList.toggle('hidden', rows.length > 0);
  renderPagination('requests');
}

function productOptionsHtml(selectedId = '') {
  const available = state.productOptions.filter((product) => product.active !== false);
  return `<option value="">Selecionar produto</option>${available.map((product) => `
    <option value="${product.id}" ${Number(selectedId) === Number(product.id) ? 'selected' : ''}>
      ${escapeHtml(product.name)} — ${product.quantity} ${escapeHtml(product.unit)} disponíveis
    </option>`).join('')}`;
}

function addRequestItemRow(item = null) {
  const row = document.createElement('div');
  row.className = 'request-item-row';
  row.innerHTML = `
    <label>Produto<select class="request-item-product" required>${productOptionsHtml(item?.product?.id || item?.productId)}</select></label>
    <label>Quantidade<input class="request-item-quantity" type="number" min="1" value="${Number(item?.quantity || 1)}" required /></label>
    <button class="icon-button remove-request-item" type="button" aria-label="Remover produto">×</button>`;
  $('#requestItems').appendChild(row);
  $('.remove-request-item', row).addEventListener('click', () => {
    row.remove();
    if (!$('#requestItems').children.length) addRequestItemRow();
  });
}

async function openRequestDialog(request = null) {
  try {
    await loadProductOptions();
  } catch (error) {
    return handleApiError(error, 'Não foi possível carregar os produtos para o pedido.');
  }
  if (!state.productOptions.length) {
    toast('Sem produtos', 'Crie pelo menos um produto antes de registar pedidos.', 'info');
    return;
  }

  $('#requestForm').reset();
  $('#requestItems').innerHTML = '';
  showFormError('#requestFormError', '');
  $('#requestId').value = request?.id || '';
  $('#requestDialogTitle').textContent = request ? `Editar pedido ${request.reference}` : 'Novo pedido';
  $('#requestBeneficiaryName').value = request?.beneficiaryName || '';
  $('#requestBeneficiaryContact').value = request?.beneficiaryContact || '';
  $('#requestDate').value = toDateTimeInput(request?.requestedAt);
  $('#requestPriority').value = request?.priority || 'Normal';
  $('#requestStatus').value = request?.requestStatus || 'Pendente';
  $('#requestStatusLabel').classList.toggle('hidden', !request);
  $('#requestNotes').value = request?.notes || '';
  (request?.items?.length ? request.items : [null]).forEach(addRequestItemRow);
  $('#requestDialog').showModal();
}

function collectRequestItems() {
  return $$('.request-item-row', $('#requestItems')).map((row) => ({
    productId: Number($('.request-item-product', row).value),
    quantity: Number($('.request-item-quantity', row).value),
  }));
}

async function saveRequest(event) {
  event.preventDefault();
  const id = Number($('#requestId').value || 0);
  const button = $('#saveRequestButton');
  showFormError('#requestFormError', '');
  const payload = {
    beneficiaryName: $('#requestBeneficiaryName').value,
    beneficiaryContact: $('#requestBeneficiaryContact').value,
    requestedAt: new Date($('#requestDate').value).toISOString(),
    priority: $('#requestPriority').value,
    notes: $('#requestNotes').value,
    items: collectRequestItems(),
  };
  if (id) payload.requestStatus = $('#requestStatus').value;

  setButtonLoading(button, true);
  try {
    await api(id ? `/api/inventory/requests/${id}` : '/api/inventory/requests', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    $('#requestDialog').close();
    toast(id ? 'Pedido atualizado' : 'Pedido criado', 'Os dados foram guardados com sucesso.');
    await Promise.all([loadRequests(), loadDashboard()]);
  } catch (error) {
    if (error?.status === 401) return handleApiError(error);
    showFormError('#requestFormError', error?.message || 'Não foi possível guardar o pedido.');
  } finally {
    setButtonLoading(button, false);
  }
}

async function deliverRequest(request) {
  const summary = requestItemsSummary(request.items);
  if (!confirm(`Confirmar a entrega do pedido ${request.reference}?\n\n${summary}\n\nO stock será descontado automaticamente.`)) return;
  try {
    const response = await api(`/api/inventory/requests/${request.id}/deliver`, { method: 'POST' });
    state.productOptions = [];
    toast('Pedido entregue', response.message || 'O stock foi atualizado.');
    await Promise.all([loadRequests(), loadDashboard()]);
  } catch (error) {
    handleApiError(error, 'Não foi possível entregar o pedido.');
  }
}

async function deleteRequest(request) {
  if (!confirm(`Eliminar o pedido ${request.reference}?`)) return;
  try {
    const response = await api(`/api/inventory/requests/${request.id}`, { method: 'DELETE' });
    toast('Pedido eliminado', response.message || 'Operação concluída.');
    await Promise.all([loadRequests(), loadDashboard()]);
  } catch (error) {
    handleApiError(error, 'Não foi possível eliminar o pedido.');
  }
}

async function loadMovements() {
  const params = {
    page: state.movements.page,
    pageSize: state.movements.pageSize,
    search: $('#movementSearch').value.trim(),
    movementType: $('#movementTypeFilter').value,
  };
  try {
    const response = await api(`/api/inventory/movements?${buildQuery(params)}`);
    state.movements.rows = response.data;
    state.movements.meta = response.meta;
    renderMovements();
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar os movimentos.');
  }
}

function renderMovements() {
  const rows = state.movements.rows;
  $('#movementsTableBody').innerHTML = rows.map((movement) => `<tr>
    <td>${formatDate(movement.movementDate, true)}</td>
    <td>${badge(movement.movementType, movement.movementType === 'Saída' ? 'warning' : movement.movementType === 'Ajuste' ? 'accent' : 'success')}</td>
    <td><div class="cell-title"><strong>${escapeHtml(movement.product?.name || 'Produto removido')}</strong><small>${escapeHtml(movement.product?.sku || '')}</small></div></td>
    <td><strong>${movement.movementType === 'Saída' ? '−' : '+'}${movement.quantity}</strong></td>
    <td>${movement.previousQuantity} → ${movement.newQuantity}</td>
    <td>${escapeHtml(movement.reason)}</td>
    <td><div class="cell-title"><strong>${escapeHtml(movement.performedByName || 'Sistema')}</strong><small>${escapeHtml(movement.performedByEmail || '')}</small></div></td>
  </tr>`).join('');
  $('#movementsEmpty').classList.toggle('hidden', rows.length > 0);
  renderPagination('movements');
}

async function loadRoles() {
  try {
    const response = await api('/api/inventory/roles');
    state.roles = response.data || [];
    fillSelect($('#userRole'), state.roles.map((role) => ({ value: role.id, label: role.name })));
    fillSelect($('#userRoleFilter'), state.roles.map((role) => role.name), 'Todos os perfis');
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar os perfis.');
  }
}

async function loadUsers() {
  const params = {
    page: state.users.page,
    pageSize: state.users.pageSize,
    search: $('#userSearch').value.trim(),
    role: $('#userRoleFilter').value,
  };
  try {
    const response = await api(`/api/inventory/users?${buildQuery(params)}`);
    state.users.rows = response.data;
    state.users.meta = response.meta;
    renderUsers();
  } catch (error) {
    handleApiError(error, 'Não foi possível carregar os utilizadores.');
  }
}

function renderUsers() {
  const rows = state.users.rows;
  $('#usersTableBody').innerHTML = rows.map((user) => `<tr>
    <td><div class="cell-title"><strong>${escapeHtml(user.fullName || user.username)}</strong><small>@${escapeHtml(user.username)}</small></div></td>
    <td>${escapeHtml(user.email)}</td>
    <td>${escapeHtml(user.phone || '—')}</td>
    <td>${badge(user.role?.name || 'Sem perfil', user.role?.name === 'Gestor' ? 'danger' : user.role?.name === 'Operador' ? 'accent' : 'neutral')}</td>
    <td>${user.blocked ? badge('Bloqueado', 'danger') : badge('Ativo', 'success')}</td>
    <td>${formatDate(user.createdAt)}</td>
    <td><div class="table-actions"><button class="table-action primary" data-user-action="edit" data-id="${user.id}">Editar</button></div></td>
  </tr>`).join('');
  $('#usersEmpty').classList.toggle('hidden', rows.length > 0);
  renderPagination('users');
}

function openUserDialog(user = null) {
  $('#userForm').reset();
  showFormError('#userFormError', '');
  $('#userId').value = user?.id || '';
  $('#userDialogTitle').textContent = user ? 'Editar utilizador' : 'Novo utilizador';
  $('#userFullName').value = user?.fullName || '';
  $('#username').value = user?.username || '';
  $('#userEmail').value = user?.email || '';
  $('#userPhone').value = user?.phone || '';
  $('#userRole').value = user?.role?.id || state.roles.find((role) => role.name === 'Consulta')?.id || '';
  $('#userPassword').required = !user;
  $('#userPassword').value = '';
  $('#userBlocked').checked = Boolean(user?.blocked);
  $('#userBlockedLabel').classList.toggle('hidden', !user);
  $('#passwordHint').textContent = user ? 'Deixe em branco para manter a palavra-passe atual.' : 'Mínimo de 8 caracteres.';
  $('#userDialog').showModal();
}

async function saveUser(event) {
  event.preventDefault();
  const id = Number($('#userId').value || 0);
  const button = $('#saveUserButton');
  showFormError('#userFormError', '');
  const payload = {
    fullName: $('#userFullName').value,
    username: $('#username').value,
    email: $('#userEmail').value,
    phone: $('#userPhone').value,
    roleId: Number($('#userRole').value),
  };
  if ($('#userPassword').value) payload.password = $('#userPassword').value;
  if (id) payload.blocked = $('#userBlocked').checked;

  setButtonLoading(button, true);
  try {
    await api(id ? `/api/inventory/users/${id}` : '/api/inventory/users', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    $('#userDialog').close();
    toast(id ? 'Utilizador atualizado' : 'Utilizador criado', 'O acesso foi configurado com sucesso.');
    await loadUsers();
    if (id === state.user.id) {
      const me = await api('/api/inventory/me');
      state.user = me.data;
      updateUserUI();
    }
  } catch (error) {
    if (error?.status === 401) return handleApiError(error);
    showFormError('#userFormError', error?.message || 'Não foi possível guardar o utilizador.');
  } finally {
    setButtonLoading(button, false);
  }
}

function renderPagination(key) {
  const section = state[key];
  const meta = section.meta || { page: 1, pageCount: 1, total: 0 };
  $(`#${key}PageInfo`).textContent = `Página ${meta.page} de ${meta.pageCount} · ${meta.total} registos`;
  $(`#${key}Prev`).disabled = meta.page <= 1;
  $(`#${key}Next`).disabled = meta.page >= meta.pageCount;
}

async function changePage(key, direction) {
  const section = state[key];
  const pageCount = section.meta?.pageCount || 1;
  section.page = Math.min(pageCount, Math.max(1, section.page + direction));
  if (key === 'products') await loadProducts();
  if (key === 'requests') await loadRequests();
  if (key === 'movements') await loadMovements();
  if (key === 'users') await loadUsers();
}

function resetPageAndLoad(key, loader) {
  state[key].page = 1;
  loader();
}

function bindEvents() {
  $('#loginForm').addEventListener('submit', login);
  $('#logoutButton').addEventListener('click', () => clearSession());
  $('#menuButton').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#refreshButton').addEventListener('click', () => navigate(state.currentPage));

  $$('.nav-item').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.page)));
  $$('[data-go]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.go, { stock: button.dataset.stock })));
  $$('.modal-close').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  $$('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  }));

  const productSearchHandler = debounce(() => resetPageAndLoad('products', loadProducts));
  $('#productSearch').addEventListener('input', productSearchHandler);
  $('#productCategoryFilter').addEventListener('change', () => resetPageAndLoad('products', loadProducts));
  $('#productStockFilter').addEventListener('change', () => resetPageAndLoad('products', loadProducts));
  $('#clearProductFilters').addEventListener('click', () => {
    $('#productSearch').value = '';
    $('#productCategoryFilter').value = '';
    $('#productStockFilter').value = '';
    resetPageAndLoad('products', loadProducts);
  });
  $('#productsPrev').addEventListener('click', () => changePage('products', -1));
  $('#productsNext').addEventListener('click', () => changePage('products', 1));
  $('#newProductButton').addEventListener('click', () => openProductDialog());
  $('#productForm').addEventListener('submit', saveProduct);
  $('#stockForm').addEventListener('submit', saveStock);
  $('#exportProductsButton').addEventListener('click', async () => {
    try { await downloadFile('/api/inventory/reports/products.csv', 'inventario.csv'); }
    catch (error) { handleApiError(error, 'Não foi possível exportar o inventário.'); }
  });
  $('#productsTableBody').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-product-action]');
    if (!button) return;
    const product = state.products.rows.find((item) => item.id === Number(button.dataset.id));
    if (!product) return;
    if (button.dataset.productAction === 'edit') openProductDialog(product);
    if (button.dataset.productAction === 'stock') openStockDialog(product);
    if (button.dataset.productAction === 'delete') deleteProduct(product);
  });

  const requestSearchHandler = debounce(() => resetPageAndLoad('requests', loadRequests));
  $('#requestSearch').addEventListener('input', requestSearchHandler);
  $('#requestStatusFilter').addEventListener('change', () => resetPageAndLoad('requests', loadRequests));
  $('#requestPriorityFilter').addEventListener('change', () => resetPageAndLoad('requests', loadRequests));
  $('#clearRequestFilters').addEventListener('click', () => {
    $('#requestSearch').value = '';
    $('#requestStatusFilter').value = '';
    $('#requestPriorityFilter').value = '';
    resetPageAndLoad('requests', loadRequests);
  });
  $('#requestsPrev').addEventListener('click', () => changePage('requests', -1));
  $('#requestsNext').addEventListener('click', () => changePage('requests', 1));
  $('#newRequestButton').addEventListener('click', () => openRequestDialog());
  $('#addRequestItemButton').addEventListener('click', () => addRequestItemRow());
  $('#requestForm').addEventListener('submit', saveRequest);
  $('#exportRequestsButton').addEventListener('click', async () => {
    try { await downloadFile('/api/inventory/reports/requests.csv', 'pedidos.csv'); }
    catch (error) { handleApiError(error, 'Não foi possível exportar os pedidos.'); }
  });
  $('#requestsTableBody').addEventListener('click', (event) => {
    const button = event.target.closest('[data-request-action]');
    if (!button) return;
    const request = state.requests.rows.find((item) => item.id === Number(button.dataset.id));
    if (!request) return;
    if (button.dataset.requestAction === 'edit') openRequestDialog(request);
    if (button.dataset.requestAction === 'deliver') deliverRequest(request);
    if (button.dataset.requestAction === 'delete') deleteRequest(request);
  });

  const movementSearchHandler = debounce(() => resetPageAndLoad('movements', loadMovements));
  $('#movementSearch').addEventListener('input', movementSearchHandler);
  $('#movementTypeFilter').addEventListener('change', () => resetPageAndLoad('movements', loadMovements));
  $('#clearMovementFilters').addEventListener('click', () => {
    $('#movementSearch').value = '';
    $('#movementTypeFilter').value = '';
    resetPageAndLoad('movements', loadMovements);
  });
  $('#movementsPrev').addEventListener('click', () => changePage('movements', -1));
  $('#movementsNext').addEventListener('click', () => changePage('movements', 1));

  const userSearchHandler = debounce(() => resetPageAndLoad('users', loadUsers));
  $('#userSearch').addEventListener('input', userSearchHandler);
  $('#userRoleFilter').addEventListener('change', () => resetPageAndLoad('users', loadUsers));
  $('#clearUserFilters').addEventListener('click', () => {
    $('#userSearch').value = '';
    $('#userRoleFilter').value = '';
    resetPageAndLoad('users', loadUsers);
  });
  $('#usersPrev').addEventListener('click', () => changePage('users', -1));
  $('#usersNext').addEventListener('click', () => changePage('users', 1));
  $('#newUserButton').addEventListener('click', () => openUserDialog());
  $('#userForm').addEventListener('submit', saveUser);
  $('#usersTableBody').addEventListener('click', (event) => {
    const button = event.target.closest('[data-user-action]');
    if (!button) return;
    const user = state.users.rows.find((item) => item.id === Number(button.dataset.id));
    if (user) openUserDialog(user);
  });
}

function initializeStaticOptions() {
  fillSelect($('#productCategoryFilter'), CATEGORIES, 'Todas as categorias');
  fillSelect($('#productCategory'), CATEGORIES);
  fillSelect($('#productUnit'), UNITS);
  fillSelect($('#productCondition'), CONDITIONS);
  fillSelect($('#requestPriority'), PRIORITIES);
  fillSelect($('#requestStatus'), REQUEST_STATUSES.filter((status) => status !== 'Entregue'));
  fillSelect($('#requestStatusFilter'), REQUEST_STATUSES, 'Todos os estados');
  fillSelect($('#requestPriorityFilter'), PRIORITIES, 'Todas as prioridades');
}

async function boot() {
  initializeStaticOptions();
  bindEvents();
  if (!authStore.token) {
    setAuthView(false);
    return;
  }
  try {
    await initializeAuthenticatedApp();
  } catch (error) {
    authStore.clear();
    setAuthView(false);
    if (error?.status !== 401) toast('Não foi possível iniciar', error?.message || 'Verifique se o servidor está ligado.', 'error');
  }
}

boot();
