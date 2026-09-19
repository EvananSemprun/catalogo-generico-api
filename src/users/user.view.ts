/** Un administrador, tal como lo ve el panel. Nunca incluye el hash. */
export class AdminUserView {
  id: string;
  email: string;
  name: string;
  active: boolean;
  createdAt: Date;
}
