import { tk } from "../../lib/i18n.js";

// Picture, colour and name of each workshop role. Display only: what a role may do is decided elsewhere.
// "accounts" has no login role yet; its picture is ready for when it does.
const ROLE_FACE = {
  main:       { img: "boss",       color: "var(--role-owner)",      name: "rlOwner" },
  manager:    { img: "manager",    color: "var(--role-manager)",    name: "rlManager" },
  controller: { img: "controller", color: "var(--role-controller)", name: "rlController" },
  mechanic:   { img: "mechanic",   color: "var(--role-mechanic)",   name: "rlMechanic" },
  estimator:  { img: "estimator",  color: "var(--role-estimator)",  name: "roleEstimator" },
  accounts:   { img: "cashier",    color: "var(--role-accounts)",   name: "rlAccounts" },
};
const faceOf = (wsSubRole) => ROLE_FACE[wsSubRole] || ROLE_FACE.main;

export function RoleAvatar({ role, size = 40 }) {
  const f = faceOf(role);
  return <img src={`${import.meta.env.BASE_URL}avatars/${f.img}.svg`} alt="" width={size} height={size} draggable={false}
    style={{ width: size, height: size, borderRadius: "50%", border: `2px solid ${f.color}`, background: "var(--surface2)", flexShrink: 0, display: "block" }} />;
}

export function RoleBadge({ role }) {
  const f = faceOf(role);
  return <span className="ws-role-badge" style={{ background: f.color }}>{tk(f.name)}</span>;
}

// Top of every page on a phone, where the side menu with the same details is hidden
export function RoleBar({ role, name }) {
  return (
    <div className="ws-role-bar">
      <RoleAvatar role={role} size={36} />
      <RoleBadge role={role} />
      <span className="ws-role-name" title={name}>{name}</span>
    </div>
  );
}
