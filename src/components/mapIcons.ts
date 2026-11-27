import L from 'leaflet';

export function ambulanceIcon(heading: number, active: boolean) {
  const ring = active
    ? `<span class="cp-radar"></span><span class="cp-radar cp-radar-2"></span>`
    : '';
  return L.divIcon({
    className: 'cp-icon',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<div class="cp-amb">${ring}
      <svg viewBox="0 0 40 40" width="40" height="40" style="transform: rotate(${heading}deg)">
        <g>
          <rect x="12" y="6" width="16" height="28" rx="4" fill="#f8fafc" stroke="#ef4444" stroke-width="2"/>
          <rect x="14" y="9" width="12" height="6" rx="1.5" fill="#0f172a"/>
          <rect x="18.5" y="19" width="3" height="10" fill="#ef4444"/>
          <rect x="15" y="22.5" width="10" height="3" fill="#ef4444"/>
          <rect x="15" y="4" width="4" height="3" rx="1" fill="${active ? '#ef4444' : '#64748b'}"/>
          <rect x="21" y="4" width="4" height="3" rx="1" fill="${active ? '#3b82f6' : '#64748b'}"/>
        </g>
      </svg></div>`,
  });
}

export function junctionIcon(id: string, color: string, label: string, selected: boolean) {
  return L.divIcon({
    className: 'cp-icon',
    iconSize: [30, 46],
    iconAnchor: [15, 23],
    html: `<div class="cp-jnc ${selected ? 'cp-jnc-sel' : ''}" title="${id}">
      <div class="cp-jnc-body">
        <span style="background:${color === '#EF4444' ? '#EF4444' : '#3f1d1d'}"></span>
        <span style="background:${color === '#F59E0B' || color === '#EAB308' ? '#F59E0B' : '#3d2f0f'}"></span>
        <span style="background:${color === '#10B981' ? '#10B981' : '#0f3326'}"></span>
      </div>
      <div class="cp-jnc-label">${label}</div>
    </div>`,
  });
}

export function userIcon(color: string, pulse: boolean, selected: boolean) {
  return L.divIcon({
    className: 'cp-icon',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<div class="cp-user ${pulse ? 'cp-user-pulse' : ''} ${selected ? 'cp-user-sel' : ''}" style="--c:${color}"></div>`,
  });
}

export function deviceIcon() {
  return L.divIcon({
    className: 'cp-icon',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    html: `<div class="cp-device"></div>`,
  });
}
