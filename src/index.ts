const ROLE_UID = 'plugin::users-permissions.role';
const PERMISSION_UID = 'plugin::users-permissions.permission';
const USER_UID = 'plugin::users-permissions.user';

const roleDefinitions = [
  {
    name: 'Gestor',
    type: 'gestor',
    description: 'Acesso total ao inventário, pedidos, relatórios e utilizadores.',
  },
  {
    name: 'Operador',
    type: 'operador',
    description: 'Gestão operacional de produtos, stock e pedidos.',
  },
  {
    name: 'Consulta',
    type: 'consulta',
    description: 'Acesso apenas de consulta a dashboards, inventário e relatórios.',
  },
];

const commonActions = [
  'api::inventory.inventory.me',
  'api::inventory.inventory.dashboard',
  'api::inventory.inventory.products',
  'api::inventory.inventory.product',
  'api::inventory.inventory.requests',
  'api::inventory.inventory.request',
  'api::inventory.inventory.movements',
  'api::inventory.inventory.exportProducts',
  'api::inventory.inventory.exportRequests',
];

const operatorActions = [
  ...commonActions,
  'api::inventory.inventory.createProduct',
  'api::inventory.inventory.updateProduct',
  'api::inventory.inventory.adjustStock',
  'api::inventory.inventory.createRequest',
  'api::inventory.inventory.updateRequest',
  'api::inventory.inventory.deliverRequest',
];

const managerActions = [
  ...operatorActions,
  'api::inventory.inventory.deleteProduct',
  'api::inventory.inventory.deleteRequest',
  'api::inventory.inventory.roles',
  'api::inventory.inventory.users',
  'api::inventory.inventory.createUser',
  'api::inventory.inventory.updateUser',
];

const actionsByRole: Record<string, string[]> = {
  Gestor: managerActions,
  Operador: operatorActions,
  Consulta: commonActions,
};

const ensureRolesAndPermissions = async () => {
  for (const definition of roleDefinitions) {
    let role = await strapi.db.query(ROLE_UID).findOne({ where: { type: definition.type } });

    if (!role) {
      role = await strapi.db.query(ROLE_UID).create({ data: definition });
      strapi.log.info(`[Inventário] Perfil criado: ${definition.name}`);
    } else if (role.name !== definition.name || role.description !== definition.description) {
      role = await strapi.db.query(ROLE_UID).update({
        where: { id: role.id },
        data: { name: definition.name, description: definition.description },
      });
    }

    const existingPermissions = await strapi.db.query(PERMISSION_UID).findMany({
      where: { role: { id: role.id } },
    });
    const existingActions = new Set(existingPermissions.map((permission: any) => permission.action));

    for (const action of actionsByRole[definition.name]) {
      if (!existingActions.has(action)) {
        await strapi.db.query(PERMISSION_UID).create({
          data: { action, role: role.id },
        });
      }
    }
  }
};

const disablePublicRegistration = async () => {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const advanced: any = (await pluginStore.get({ key: 'advanced' })) || {};
  if (advanced.allow_register !== false) {
    await pluginStore.set({ key: 'advanced', value: { ...advanced, allow_register: false } });
  }
};

const ensureInitialManager = async () => {
  const email = (process.env.BOOTSTRAP_MANAGER_EMAIL || 'gestor@cruzvermelha.local').toLowerCase();
  const password = process.env.BOOTSTRAP_MANAGER_PASSWORD || 'CruzVermelha2026!';
  const fullName = process.env.BOOTSTRAP_MANAGER_NAME || 'Gestor do Inventário';

  const existingUser = await strapi.db.query(USER_UID).findOne({ where: { email } });
  if (existingUser) return;

  const role = await strapi.db.query(ROLE_UID).findOne({ where: { type: 'gestor' } });
  if (!role) {
    strapi.log.error('[Inventário] Não foi possível criar o gestor inicial: perfil Gestor inexistente.');
    return;
  }

  const usernameBase = email.split('@')[0].replace(/[^a-z0-9._-]/gi, '') || 'gestor';
  await strapi.plugin('users-permissions').service('user').add({
    username: usernameBase,
    fullName,
    email,
    password,
    provider: 'local',
    confirmed: true,
    blocked: false,
    role: role.id,
  });

  strapi.log.info(`[Inventário] Utilizador Gestor inicial criado: ${email}`);
};

export default {
  register() {},

  async bootstrap() {
    await ensureRolesAndPermissions();
    await disablePublicRegistration();
    await ensureInitialManager();
  },
};
