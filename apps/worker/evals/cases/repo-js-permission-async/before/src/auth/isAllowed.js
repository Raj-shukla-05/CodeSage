const EDITORS = ['owner', 'admin'];

export function isAllowed(user, action) {
  return action === 'read' || EDITORS.includes(user.role);
}
