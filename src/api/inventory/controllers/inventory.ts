import crypto from 'crypto';

const PRODUCT_UID = 'api::product.product';
const REQUEST_UID = 'api::request.request';
const ITEM_UID = 'api::request-item.request-item';
const MOVEMENT_UID = 'api::stock-movement.stock-movement';
const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';

const ROLE_GESTOR = 'Gestor';
const ROLE_OPERADOR = 'Operador';
const ROLE_CONSULTA = 'Consulta';

const PRODUCT_CATEGORIES = [
  'Alimentação',
  'Higiene',
  'Roupa',
  'Medicamentos',
  'Material Escolar',
  'Brinquedos',
  'Equipamento',
  'Outros',
];

const PRODUCT_UNITS = ['Unidade', 'Caixa', 'Pacote', 'Quilograma', 'Litro', 'Par', 'Conjunto'];
const PRODUCT_CONDITIONS = ['Novo', 'Bom', 'Usado', 'Danificado', 'Expirado'];
const REQUEST_PRIORITIES = ['Baixa', 'Normal', 'Alta', 'Urgente'];
const REQUEST_STATUSES = ['Pendente', 'Aprovado', 'Em preparação', 'Entregue', 'Rejeitado'];

const asString = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value.trim() : fallback;

const asOptionalString = (value: unknown) => {
  const parsed = asString(value);
  return parsed || null;
};

const asInteger = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
};

const asBoolean = (value: unknown, fallback = false) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0) return false;
  return fallback;
};

const paginationFrom = (query: any) => {
  const page = Math.max(1, asInteger(query?.page, 1));
  const pageSize = Math.min(100, Math.max(1, asInteger(query?.pageSize, 20)));
  return { page, pageSize, offset: (page - 1) * pageSize };
};

const getBody = (ctx: any) => ctx.request.body?.data ?? ctx.request.body ?? {};

const parseDateOrNull = (value: unknown) => {
  const text = asString(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const parseDateOnlyOrNull = (value: unknown) => {
  const text = asString(value);
  if (!text) return null;
  const match = /^\d{4}-\d{2}-\d{2}$/.test(text);
  return match ? text : null;
};

const randomCode = (prefix: string) => {
  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
    date.getDate()
  ).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const csvEscape = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

const productState = (product: any) => {
  const quantity = Number(product.quantity || 0);
  const minimumStock = Number(product.minimumStock || 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let expiryStatus = 'Sem validade';
  let daysToExpire: number | null = null;
  if (product.expireDate) {
    const expire = new Date(`${product.expireDate}T00:00:00`);
    daysToExpire = Math.ceil((expire.getTime() - today.getTime()) / 86_400_000);
    if (daysToExpire < 0) expiryStatus = 'Expirado';
    else if (daysToExpire <= 30) expiryStatus = 'A expirar';
    else expiryStatus = 'Válido';
  }

  return {
    ...product,
    stockStatus: quantity <= minimumStock ? 'Baixo' : 'Normal',
    expiryStatus,
    daysToExpire,
  };
};

const sanitizeUser = (user: any) => ({
  id: user.id,
  username: user.username,
  fullName: user.fullName || user.username,
  email: user.email,
  phone: user.phone || '',
  confirmed: Boolean(user.confirmed),
  blocked: Boolean(user.blocked),
  role: user.role ? { id: user.role.id, name: user.role.name, type: user.role.type } : null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const getCurrentUser = async (ctx: any) => {
  ctx.assert(ctx.state.user?.id, 401, 'É necessário iniciar sessão.');
  const user = await strapi.db.query(USER_UID).findOne({
    where: { id: ctx.state.user.id },
    populate: ['role'],
  });
  ctx.assert(user && !user.blocked, 401, 'A conta não está disponível.');
  return user;
};

const requireRole = (ctx: any, user: any, allowedRoles: string[]) => {
  if (!allowedRoles.includes(user.role?.name)) {
    ctx.throw(403, 'O seu perfil não tem permissão para executar esta operação.');
  }
};

const productPopulate = [] as any[];
const requestPopulate = {
  items: {
    populate: ['product'],
  },
} as any;

const fetchRequest = async (id: number) =>
  strapi.db.query(REQUEST_UID).findOne({ where: { id }, populate: requestPopulate });

const createMovement = async ({
  product,
  request,
  movementType,
  quantity,
  previousQuantity,
  newQuantity,
  reason,
  user,
}: any) =>
  strapi.db.query(MOVEMENT_UID).create({
    data: {
      movementType,
      quantity: Math.abs(quantity),
      previousQuantity,
      newQuantity,
      reason,
      movementDate: new Date().toISOString(),
      performedById: user.id,
      performedByName: user.fullName || user.username,
      performedByEmail: user.email,
      product: product.id,
      request: request?.id ?? null,
    },
  });

const validateProductInput = (body: any, existing?: any) => {
  const name = asString(body.name, existing?.name || '');
  const category = asString(body.category, existing?.category || '');
  const unit = asString(body.unit, existing?.unit || 'Unidade');
  const location = asString(body.location, existing?.location || '');
  const condition = asString(body.condition, existing?.condition || 'Novo');
  const minimumStock = asInteger(body.minimumStock, existing?.minimumStock ?? 0);

  if (name.length < 2) throw new Error('O nome do produto deve ter pelo menos 2 caracteres.');
  if (!PRODUCT_CATEGORIES.includes(category)) throw new Error('A categoria selecionada é inválida.');
  if (!PRODUCT_UNITS.includes(unit)) throw new Error('A unidade selecionada é inválida.');
  if (!location) throw new Error('A localização é obrigatória.');
  if (!PRODUCT_CONDITIONS.includes(condition)) throw new Error('O estado do produto é inválido.');
  if (minimumStock < 0) throw new Error('O stock mínimo não pode ser negativo.');

  const resolveOptionalText = (key: string) =>
    body[key] === undefined ? existing?.[key] ?? null : asOptionalString(body[key]);
  const resolveDate = (key: string) =>
    body[key] === undefined ? existing?.[key] ?? null : parseDateOnlyOrNull(body[key]);

  return {
    name,
    category,
    unit,
    location,
    condition,
    minimumStock,
    receivedDate: resolveDate('receivedDate'),
    expireDate: resolveDate('expireDate'),
    donor: resolveOptionalText('donor'),
    barcode: resolveOptionalText('barcode'),
    notes: resolveOptionalText('notes'),
    active: body.active === undefined ? existing?.active ?? true : asBoolean(body.active, true),
  };
};

const validateRequestItems = async (items: any[]) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('O pedido deve conter pelo menos um produto.');
  }

  const normalized: any[] = [];
  const seen = new Set<number>();

  for (const raw of items) {
    const productId = asInteger(raw.productId ?? raw.product?.id, 0);
    const quantity = asInteger(raw.quantity, 0);
    if (!productId || quantity < 1) throw new Error('Todos os itens devem ter produto e quantidade válida.');
    if (seen.has(productId)) throw new Error('O mesmo produto não pode aparecer duas vezes no pedido.');

    const product = await strapi.db.query(PRODUCT_UID).findOne({ where: { id: productId } });
    if (!product || !product.active) throw new Error('Um dos produtos selecionados não está disponível.');

    seen.add(productId);
    normalized.push({ product, quantity });
  }

  return normalized;
};

export default {
  async me(ctx: any) {
    const user = await getCurrentUser(ctx);
    ctx.body = { data: sanitizeUser(user) };
  },

  async dashboard(ctx: any) {
    await getCurrentUser(ctx);

    const [products, requests, recentMovements] = await Promise.all([
      strapi.db.query(PRODUCT_UID).findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      strapi.db.query(REQUEST_UID).findMany({ orderBy: { requestedAt: 'desc' } }),
      strapi.db.query(MOVEMENT_UID).findMany({
        populate: ['product', 'request'],
        orderBy: { movementDate: 'desc' },
        limit: 8,
      }),
    ]);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const inThirtyDays = new Date(today);
    inThirtyDays.setDate(inThirtyDays.getDate() + 30);

    const lowStockProducts = products.filter(
      (product: any) => Number(product.quantity || 0) <= Number(product.minimumStock || 0)
    );
    const expiredProducts = products.filter((product: any) => {
      if (!product.expireDate) return false;
      return new Date(`${product.expireDate}T00:00:00`) < today;
    });
    const expiringProducts = products.filter((product: any) => {
      if (!product.expireDate) return false;
      const expire = new Date(`${product.expireDate}T00:00:00`);
      return expire >= today && expire <= inThirtyDays;
    });

    const byCategory = products.reduce((acc: Record<string, number>, product: any) => {
      acc[product.category] = (acc[product.category] || 0) + Number(product.quantity || 0);
      return acc;
    }, {});

    const requestsByStatus = REQUEST_STATUSES.reduce((acc: Record<string, number>, status) => {
      acc[status] = requests.filter((request: any) => request.requestStatus === status).length;
      return acc;
    }, {});

    ctx.body = {
      data: {
        totals: {
          products: products.length,
          units: products.reduce((sum: number, product: any) => sum + Number(product.quantity || 0), 0),
          lowStock: lowStockProducts.length,
          expired: expiredProducts.length,
          expiringSoon: expiringProducts.length,
          requests: requests.length,
          pendingRequests: requestsByStatus.Pendente || 0,
        },
        byCategory,
        requestsByStatus,
        alerts: {
          lowStock: lowStockProducts.slice(0, 10).map(productState),
          expired: expiredProducts.slice(0, 10).map(productState),
          expiringSoon: expiringProducts.slice(0, 10).map(productState),
        },
        recentMovements,
      },
    };
  },

  async products(ctx: any) {
    await getCurrentUser(ctx);
    const { page, pageSize, offset } = paginationFrom(ctx.query);
    const search = asString(ctx.query?.search);
    const category = asString(ctx.query?.category);
    const location = asString(ctx.query?.location);
    const stock = asString(ctx.query?.stock);
    const activeOnly = ctx.query?.includeInactive !== 'true';

    const where: any = {};
    if (activeOnly) where.active = true;
    if (category) where.category = category;
    if (location) where.location = { $containsi: location };
    if (search) {
      where.$or = [
        { name: { $containsi: search } },
        { sku: { $containsi: search } },
        { barcode: { $containsi: search } },
        { donor: { $containsi: search } },
      ];
    }

    let rows = await strapi.db.query(PRODUCT_UID).findMany({
      where,
      populate: productPopulate,
      orderBy: { name: 'asc' },
    });

    rows = rows.map(productState);
    if (stock === 'low') rows = rows.filter((product: any) => product.stockStatus === 'Baixo');
    if (stock === 'normal') rows = rows.filter((product: any) => product.stockStatus === 'Normal');
    if (stock === 'expired') rows = rows.filter((product: any) => product.expiryStatus === 'Expirado');
    if (stock === 'expiring') rows = rows.filter((product: any) => product.expiryStatus === 'A expirar');

    const total = rows.length;
    ctx.body = {
      data: rows.slice(offset, offset + pageSize),
      meta: { page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), total },
    };
  },

  async product(ctx: any) {
    await getCurrentUser(ctx);
    const id = asInteger(ctx.params.id, 0);
    const product = await strapi.db.query(PRODUCT_UID).findOne({ where: { id } });
    if (!product) return ctx.notFound('Produto não encontrado.');
    ctx.body = { data: productState(product) };
  },

  async createProduct(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const body = getBody(ctx);

    try {
      const validated = validateProductInput(body);
      const quantity = Math.max(0, asInteger(body.quantity, 0));
      const sku = asString(body.sku) || randomCode('CVP');

      const duplicate = await strapi.db.query(PRODUCT_UID).findOne({ where: { sku } });
      if (duplicate) return ctx.badRequest('Já existe um produto com esse código/SKU.');

      const product = await strapi.db.transaction(async () => {
        const created = await strapi.db.query(PRODUCT_UID).create({
          data: { ...validated, sku, quantity },
        });
        if (quantity > 0) {
          await createMovement({
            product: created,
            movementType: 'Entrada',
            quantity,
            previousQuantity: 0,
            newQuantity: quantity,
            reason: 'Stock inicial do produto',
            user,
          });
        }
        return created;
      });

      ctx.status = 201;
      ctx.body = { data: productState(product) };
    } catch (error: any) {
      ctx.badRequest(error.message || 'Não foi possível criar o produto.');
    }
  },

  async updateProduct(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const id = asInteger(ctx.params.id, 0);
    const existing = await strapi.db.query(PRODUCT_UID).findOne({ where: { id } });
    if (!existing) return ctx.notFound('Produto não encontrado.');

    try {
      const body = getBody(ctx);
      const validated = validateProductInput(body, existing);
      const sku = asString(body.sku, existing.sku);
      if (sku !== existing.sku) {
        const duplicate = await strapi.db.query(PRODUCT_UID).findOne({ where: { sku } });
        if (duplicate) return ctx.badRequest('Já existe um produto com esse código/SKU.');
      }

      const product = await strapi.db.query(PRODUCT_UID).update({
        where: { id },
        data: { ...validated, sku },
      });
      ctx.body = { data: productState(product) };
    } catch (error: any) {
      ctx.badRequest(error.message || 'Não foi possível atualizar o produto.');
    }
  },

  async deleteProduct(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR]);
    const id = asInteger(ctx.params.id, 0);
    const existing = await strapi.db.query(PRODUCT_UID).findOne({ where: { id } });
    if (!existing) return ctx.notFound('Produto não encontrado.');

    const linkedItems = await strapi.db.query(ITEM_UID).count({ where: { product: { id } } });
    if (linkedItems > 0) {
      const product = await strapi.db.query(PRODUCT_UID).update({ where: { id }, data: { active: false } });
      ctx.body = {
        data: productState(product),
        message: 'O produto tinha histórico associado e foi desativado em vez de eliminado.',
      };
      return;
    }

    await strapi.db.query(MOVEMENT_UID).deleteMany({ where: { product: { id } } });
    await strapi.db.query(PRODUCT_UID).delete({ where: { id } });
    ctx.body = { data: { id }, message: 'Produto eliminado.' };
  },

  async adjustStock(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const id = asInteger(ctx.params.id, 0);
    const product = await strapi.db.query(PRODUCT_UID).findOne({ where: { id } });
    if (!product) return ctx.notFound('Produto não encontrado.');

    const body = getBody(ctx);
    const mode = asString(body.mode);
    const quantity = asInteger(body.quantity, -1);
    const reason = asString(body.reason);
    if (!['add', 'subtract', 'set'].includes(mode)) return ctx.badRequest('Tipo de ajuste inválido.');
    if (quantity < 0 || (mode !== 'set' && quantity === 0)) return ctx.badRequest('Indique uma quantidade válida.');
    if (reason.length < 3) return ctx.badRequest('Indique o motivo do ajuste.');

    const previousQuantity = Number(product.quantity || 0);
    let newQuantity = previousQuantity;
    if (mode === 'add') newQuantity += quantity;
    if (mode === 'subtract') newQuantity -= quantity;
    if (mode === 'set') newQuantity = quantity;
    if (newQuantity < 0) return ctx.badRequest('O ajuste deixaria o stock negativo.');
    if (newQuantity === previousQuantity) return ctx.badRequest('O ajuste não altera a quantidade atual.');

    const difference = newQuantity - previousQuantity;
    const movementType = mode === 'add' ? 'Entrada' : mode === 'subtract' ? 'Saída' : 'Ajuste';

    const updated = await strapi.db.transaction(async () => {
      const changed = await strapi.db.query(PRODUCT_UID).update({
        where: { id },
        data: { quantity: newQuantity },
      });
      await createMovement({
        product: changed,
        movementType,
        quantity: Math.abs(difference),
        previousQuantity,
        newQuantity,
        reason,
        user,
      });
      return changed;
    });

    ctx.body = { data: productState(updated), message: 'Stock atualizado com sucesso.' };
  },

  async requests(ctx: any) {
    await getCurrentUser(ctx);
    const { page, pageSize, offset } = paginationFrom(ctx.query);
    const search = asString(ctx.query?.search);
    const status = asString(ctx.query?.status);
    const priority = asString(ctx.query?.priority);

    const where: any = {};
    if (status) where.requestStatus = status;
    if (priority) where.priority = priority;
    if (search) {
      where.$or = [
        { reference: { $containsi: search } },
        { beneficiaryName: { $containsi: search } },
        { beneficiaryContact: { $containsi: search } },
      ];
    }

    const [rows, total] = await Promise.all([
      strapi.db.query(REQUEST_UID).findMany({
        where,
        populate: requestPopulate,
        orderBy: { requestedAt: 'desc' },
        offset,
        limit: pageSize,
      }),
      strapi.db.query(REQUEST_UID).count({ where }),
    ]);

    ctx.body = {
      data: rows,
      meta: { page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), total },
    };
  },

  async request(ctx: any) {
    await getCurrentUser(ctx);
    const id = asInteger(ctx.params.id, 0);
    const request = await fetchRequest(id);
    if (!request) return ctx.notFound('Pedido não encontrado.');
    ctx.body = { data: request };
  },

  async createRequest(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const body = getBody(ctx);

    try {
      const beneficiaryName = asString(body.beneficiaryName);
      if (beneficiaryName.length < 2) throw new Error('O nome do beneficiário é obrigatório.');
      const priority = asString(body.priority, 'Normal');
      if (!REQUEST_PRIORITIES.includes(priority)) throw new Error('A prioridade selecionada é inválida.');
      const items = await validateRequestItems(body.items);

      const reference = asString(body.reference) || randomCode('PED');
      const duplicate = await strapi.db.query(REQUEST_UID).findOne({ where: { reference } });
      if (duplicate) throw new Error('Já existe um pedido com essa referência.');

      const createdId = await strapi.db.transaction(async () => {
        const request = await strapi.db.query(REQUEST_UID).create({
          data: {
            reference,
            beneficiaryName,
            beneficiaryContact: asOptionalString(body.beneficiaryContact),
            requestedAt: parseDateOrNull(body.requestedAt) || new Date().toISOString(),
            priority,
            requestStatus: 'Pendente',
            deliveredAt: null,
            notes: asOptionalString(body.notes),
            createdByName: user.fullName || user.username,
          },
        });

        for (const item of items) {
          await strapi.db.query(ITEM_UID).create({
            data: {
              quantity: item.quantity,
              fulfilledQuantity: 0,
              product: item.product.id,
              request: request.id,
            },
          });
        }
        return request.id;
      });

      ctx.status = 201;
      ctx.body = { data: await fetchRequest(createdId) };
    } catch (error: any) {
      ctx.badRequest(error.message || 'Não foi possível criar o pedido.');
    }
  },

  async updateRequest(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const id = asInteger(ctx.params.id, 0);
    const existing = await fetchRequest(id);
    if (!existing) return ctx.notFound('Pedido não encontrado.');
    if (existing.requestStatus === 'Entregue') return ctx.badRequest('Um pedido entregue não pode ser alterado.');

    const body = getBody(ctx);
    try {
      const beneficiaryName = asString(body.beneficiaryName, existing.beneficiaryName);
      if (beneficiaryName.length < 2) throw new Error('O nome do beneficiário é obrigatório.');
      const priority = asString(body.priority, existing.priority);
      const status = asString(body.requestStatus, existing.requestStatus);
      if (!REQUEST_PRIORITIES.includes(priority)) throw new Error('Prioridade inválida.');
      if (!REQUEST_STATUSES.includes(status) || status === 'Entregue') {
        throw new Error('Use a ação “Entregar” para concluir o pedido.');
      }

      let items: any[] | null = null;
      if (body.items !== undefined) items = await validateRequestItems(body.items);

      await strapi.db.transaction(async () => {
        await strapi.db.query(REQUEST_UID).update({
          where: { id },
          data: {
            beneficiaryName,
            beneficiaryContact:
              body.beneficiaryContact === undefined
                ? existing.beneficiaryContact
                : asOptionalString(body.beneficiaryContact),
            requestedAt: parseDateOrNull(body.requestedAt) || existing.requestedAt,
            priority,
            requestStatus: status,
            notes: body.notes === undefined ? existing.notes : asOptionalString(body.notes),
          },
        });

        if (items) {
          await strapi.db.query(ITEM_UID).deleteMany({ where: { request: { id } } });
          for (const item of items) {
            await strapi.db.query(ITEM_UID).create({
              data: {
                quantity: item.quantity,
                fulfilledQuantity: 0,
                product: item.product.id,
                request: id,
              },
            });
          }
        }
      });

      ctx.body = { data: await fetchRequest(id) };
    } catch (error: any) {
      ctx.badRequest(error.message || 'Não foi possível atualizar o pedido.');
    }
  },

  async deleteRequest(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR]);
    const id = asInteger(ctx.params.id, 0);
    const existing = await fetchRequest(id);
    if (!existing) return ctx.notFound('Pedido não encontrado.');
    if (existing.requestStatus === 'Entregue') {
      return ctx.badRequest('Pedidos entregues são mantidos para preservar o histórico.');
    }

    await strapi.db.transaction(async () => {
      await strapi.db.query(ITEM_UID).deleteMany({ where: { request: { id } } });
      await strapi.db.query(REQUEST_UID).delete({ where: { id } });
    });
    ctx.body = { data: { id }, message: 'Pedido eliminado.' };
  },

  async deliverRequest(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR, ROLE_OPERADOR]);
    const id = asInteger(ctx.params.id, 0);
    const request = await fetchRequest(id);
    if (!request) return ctx.notFound('Pedido não encontrado.');
    if (request.requestStatus === 'Entregue') return ctx.badRequest('O pedido já foi entregue.');
    if (request.requestStatus === 'Rejeitado') return ctx.badRequest('Um pedido rejeitado não pode ser entregue.');
    if (!request.items?.length) return ctx.badRequest('O pedido não tem itens.');

    for (const item of request.items) {
      if (!item.product) return ctx.badRequest('Existe um item sem produto associado.');
      if (Number(item.product.quantity || 0) < Number(item.quantity || 0)) {
        return ctx.badRequest(
          `Stock insuficiente para “${item.product.name}”. Disponível: ${item.product.quantity}; necessário: ${item.quantity}.`
        );
      }
    }

    await strapi.db.transaction(async () => {
      for (const item of request.items) {
        const product = await strapi.db.query(PRODUCT_UID).findOne({ where: { id: item.product.id } });
        const previousQuantity = Number(product.quantity || 0);
        const quantity = Number(item.quantity || 0);
        const newQuantity = previousQuantity - quantity;

        const updatedProduct = await strapi.db.query(PRODUCT_UID).update({
          where: { id: product.id },
          data: { quantity: newQuantity },
        });
        await strapi.db.query(ITEM_UID).update({
          where: { id: item.id },
          data: { fulfilledQuantity: quantity },
        });
        await createMovement({
          product: updatedProduct,
          request,
          movementType: 'Saída',
          quantity,
          previousQuantity,
          newQuantity,
          reason: `Entrega do pedido ${request.reference}`,
          user,
        });
      }

      await strapi.db.query(REQUEST_UID).update({
        where: { id },
        data: { requestStatus: 'Entregue', deliveredAt: new Date().toISOString() },
      });
    });

    ctx.body = { data: await fetchRequest(id), message: 'Pedido entregue e stock atualizado.' };
  },

  async movements(ctx: any) {
    await getCurrentUser(ctx);
    const { page, pageSize, offset } = paginationFrom(ctx.query);
    const search = asString(ctx.query?.search);
    const movementType = asString(ctx.query?.movementType);
    const productId = asInteger(ctx.query?.productId, 0);

    const where: any = {};
    if (movementType) where.movementType = movementType;
    if (productId) where.product = { id: productId };
    if (search) {
      where.$or = [
        { reason: { $containsi: search } },
        { performedByName: { $containsi: search } },
        { performedByEmail: { $containsi: search } },
      ];
    }

    const [rows, total] = await Promise.all([
      strapi.db.query(MOVEMENT_UID).findMany({
        where,
        populate: ['product', 'request'],
        orderBy: { movementDate: 'desc' },
        offset,
        limit: pageSize,
      }),
      strapi.db.query(MOVEMENT_UID).count({ where }),
    ]);

    ctx.body = {
      data: rows,
      meta: { page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), total },
    };
  },

  async roles(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR]);
    const roles = await strapi.db.query(ROLE_UID).findMany({
      where: { name: { $in: [ROLE_GESTOR, ROLE_OPERADOR, ROLE_CONSULTA] } },
      orderBy: { name: 'asc' },
    });
    ctx.body = { data: roles.map((role: any) => ({ id: role.id, name: role.name, type: role.type })) };
  },

  async users(ctx: any) {
    const user = await getCurrentUser(ctx);
    requireRole(ctx, user, [ROLE_GESTOR]);
    const { page, pageSize, offset } = paginationFrom(ctx.query);
    const search = asString(ctx.query?.search);
    const roleName = asString(ctx.query?.role);

    const where: any = {};
    if (search) {
      where.$or = [
        { username: { $containsi: search } },
        { fullName: { $containsi: search } },
        { email: { $containsi: search } },
      ];
    }
    if (roleName) where.role = { name: roleName };

    const [rows, total] = await Promise.all([
      strapi.db.query(USER_UID).findMany({
        where,
        populate: ['role'],
        orderBy: { createdAt: 'desc' },
        offset,
        limit: pageSize,
      }),
      strapi.db.query(USER_UID).count({ where }),
    ]);

    ctx.body = {
      data: rows.map(sanitizeUser),
      meta: { page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), total },
    };
  },

  async createUser(ctx: any) {
    const currentUser = await getCurrentUser(ctx);
    requireRole(ctx, currentUser, [ROLE_GESTOR]);
    const body = getBody(ctx);

    const fullName = asString(body.fullName);
    const username = asString(body.username) || fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.');
    const email = asString(body.email).toLowerCase();
    const password = asString(body.password);
    const roleId = asInteger(body.roleId, 0);

    if (fullName.length < 2) return ctx.badRequest('Indique o nome completo.');
    if (username.length < 3) return ctx.badRequest('O nome de utilizador deve ter pelo menos 3 caracteres.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return ctx.badRequest('Indique um email válido.');
    if (password.length < 8) return ctx.badRequest('A palavra-passe deve ter pelo menos 8 caracteres.');

    const role = await strapi.db.query(ROLE_UID).findOne({ where: { id: roleId } });
    if (!role || ![ROLE_GESTOR, ROLE_OPERADOR, ROLE_CONSULTA].includes(role.name)) {
      return ctx.badRequest('Perfil de acesso inválido.');
    }

    const existing = await strapi.db.query(USER_UID).findOne({
      where: { $or: [{ email }, { username }] },
    });
    if (existing) return ctx.badRequest('Já existe um utilizador com esse email ou nome de utilizador.');

    const created = await strapi.plugin('users-permissions').service('user').add({
      username,
      fullName,
      phone: asOptionalString(body.phone),
      email,
      password,
      provider: 'local',
      confirmed: true,
      blocked: false,
      role: role.id,
    });

    ctx.status = 201;
    ctx.body = { data: sanitizeUser(created) };
  },

  async updateUser(ctx: any) {
    const currentUser = await getCurrentUser(ctx);
    requireRole(ctx, currentUser, [ROLE_GESTOR]);
    const id = asInteger(ctx.params.id, 0);
    const existing = await strapi.db.query(USER_UID).findOne({ where: { id }, populate: ['role'] });
    if (!existing) return ctx.notFound('Utilizador não encontrado.');

    const body = getBody(ctx);
    const update: any = {};
    if (body.fullName !== undefined) update.fullName = asString(body.fullName);
    if (body.username !== undefined) update.username = asString(body.username);
    if (body.email !== undefined) update.email = asString(body.email).toLowerCase();
    if (body.phone !== undefined) update.phone = asOptionalString(body.phone);
    if (body.password) {
      const password = asString(body.password);
      if (password.length < 8) return ctx.badRequest('A palavra-passe deve ter pelo menos 8 caracteres.');
      update.password = password;
    }

    if (body.roleId !== undefined) {
      const role = await strapi.db.query(ROLE_UID).findOne({ where: { id: asInteger(body.roleId, 0) } });
      if (!role || ![ROLE_GESTOR, ROLE_OPERADOR, ROLE_CONSULTA].includes(role.name)) {
        return ctx.badRequest('Perfil de acesso inválido.');
      }
      if (id === currentUser.id && role.name !== ROLE_GESTOR) {
        return ctx.badRequest('Não pode retirar o seu próprio perfil de Gestor.');
      }
      update.role = role.id;
    }

    if (body.blocked !== undefined) {
      const blocked = asBoolean(body.blocked, false);
      if (id === currentUser.id && blocked) return ctx.badRequest('Não pode bloquear a sua própria conta.');
      update.blocked = blocked;
    }

    const changed = await strapi.plugin('users-permissions').service('user').edit(id, update);
    ctx.body = { data: sanitizeUser(changed) };
  },

  async exportProducts(ctx: any) {
    await getCurrentUser(ctx);
    const products = await strapi.db.query(PRODUCT_UID).findMany({ orderBy: { name: 'asc' } });
    const header = [
      'ID',
      'SKU',
      'Produto',
      'Categoria',
      'Unidade',
      'Quantidade',
      'Stock mínimo',
      'Localização',
      'Estado',
      'Receção',
      'Validade',
      'Doador',
      'Ativo',
    ];
    const rows = products.map((product: any) => [
      product.id,
      product.sku,
      product.name,
      product.category,
      product.unit,
      product.quantity,
      product.minimumStock,
      product.location,
      product.condition,
      product.receivedDate,
      product.expireDate,
      product.donor,
      product.active ? 'Sim' : 'Não',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvEscape).join(';')).join('\n');
    ctx.type = 'text/csv; charset=utf-8';
    ctx.attachment(`inventario-${new Date().toISOString().slice(0, 10)}.csv`);
    ctx.body = csv;
  },

  async exportRequests(ctx: any) {
    await getCurrentUser(ctx);
    const requests = await strapi.db.query(REQUEST_UID).findMany({
      populate: requestPopulate,
      orderBy: { requestedAt: 'desc' },
    });
    const header = [
      'ID',
      'Referência',
      'Beneficiário',
      'Contacto',
      'Data',
      'Prioridade',
      'Estado',
      'Entrega',
      'Itens',
      'Criado por',
    ];
    const rows = requests.map((request: any) => [
      request.id,
      request.reference,
      request.beneficiaryName,
      request.beneficiaryContact,
      request.requestedAt,
      request.priority,
      request.requestStatus,
      request.deliveredAt,
      (request.items || [])
        .map((item: any) => `${item.product?.name || 'Produto'} x${item.quantity}`)
        .join(' | '),
      request.createdByName,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvEscape).join(';')).join('\n');
    ctx.type = 'text/csv; charset=utf-8';
    ctx.attachment(`pedidos-${new Date().toISOString().slice(0, 10)}.csv`);
    ctx.body = csv;
  },
};
