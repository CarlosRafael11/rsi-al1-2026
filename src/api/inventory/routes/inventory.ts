export default {
  routes: [
    { method: 'GET', path: '/inventory/me', handler: 'inventory.me' },
    { method: 'GET', path: '/inventory/dashboard', handler: 'inventory.dashboard' },

    { method: 'GET', path: '/inventory/products', handler: 'inventory.products' },
    { method: 'GET', path: '/inventory/products/:id', handler: 'inventory.product' },
    { method: 'POST', path: '/inventory/products', handler: 'inventory.createProduct' },
    { method: 'PUT', path: '/inventory/products/:id', handler: 'inventory.updateProduct' },
    { method: 'DELETE', path: '/inventory/products/:id', handler: 'inventory.deleteProduct' },
    { method: 'POST', path: '/inventory/products/:id/stock', handler: 'inventory.adjustStock' },

    { method: 'GET', path: '/inventory/requests', handler: 'inventory.requests' },
    { method: 'GET', path: '/inventory/requests/:id', handler: 'inventory.request' },
    { method: 'POST', path: '/inventory/requests', handler: 'inventory.createRequest' },
    { method: 'PUT', path: '/inventory/requests/:id', handler: 'inventory.updateRequest' },
    { method: 'DELETE', path: '/inventory/requests/:id', handler: 'inventory.deleteRequest' },
    { method: 'POST', path: '/inventory/requests/:id/deliver', handler: 'inventory.deliverRequest' },

    { method: 'GET', path: '/inventory/movements', handler: 'inventory.movements' },
    { method: 'GET', path: '/inventory/roles', handler: 'inventory.roles' },
    { method: 'GET', path: '/inventory/users', handler: 'inventory.users' },
    { method: 'POST', path: '/inventory/users', handler: 'inventory.createUser' },
    { method: 'PUT', path: '/inventory/users/:id', handler: 'inventory.updateUser' },

    { method: 'GET', path: '/inventory/reports/products.csv', handler: 'inventory.exportProducts' },
    { method: 'GET', path: '/inventory/reports/requests.csv', handler: 'inventory.exportRequests' },
  ],
};
