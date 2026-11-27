import type { SeverityLevel } from '../types/clearpath';
import type { UserVisual } from '../state/store';

export const SEV_COLOR: Record<SeverityLevel | 'FILTERED_OUT' | 'IDLE', string> = {
  IMMEDIATE_CLEARANCE: '#EF4444',
  DIRECTIONAL_APPROACH: '#F59E0B',
  EARLY_WARNING: '#EAB308',
  CLEARED: '#10B981',
  FILTERED_OUT: '#64748B',
  IDLE: '#94A3B8',
};

export const VISUAL_COLOR: Record<UserVisual, string> = {
  FILTERED: '#64748B',
  IDLE: '#94A3B8',
  EARLY: '#EAB308',
  DIRECTIONAL: '#F59E0B',
  IMMEDIATE: '#EF4444',
  CLEARED: '#10B981',
};

export const SEV_LABEL: Record<SeverityLevel, string> = {
  IMMEDIATE_CLEARANCE: 'IMMEDIATE CLEARANCE',
  DIRECTIONAL_APPROACH: 'DIRECTIONAL APPROACH',
  EARLY_WARNING: 'EARLY WARNING',
  CLEARED: 'CLEARED',
};

export function armArrow(arm: string): { from: string; to: string; deg: number } {
  const [from = 'SOUTH', to = 'NORTH'] = arm.split('_TO_');
  const dirDeg: Record<string, number> = {
    NORTH: 0, NORTH_EAST: 45, EAST: 90, SOUTH_EAST: 135, SOUTH: 180, SOUTH_WEST: 225, WEST: 270, NORTH_WEST: 315,
  };
  return { from: from.replace(/_/g, ' '), to: to.replace(/_/g, ' '), deg: dirDeg[to] ?? 0 };
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}
