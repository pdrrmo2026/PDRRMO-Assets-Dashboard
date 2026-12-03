/**
 * Supabase database helper functions
 * Centralized CRUD operations para sa lahat ng tables
 */

import { supabase } from './supabase';
import type { Equipment, Vehicle, Personnel, ACDV, ACDVPersonnel, ActivityLog, LGUCode } from '../types';

export interface AuthenticatedUser {
  username: string;
  role: 'admin' | 'lgu' | 'viewer';
  agency: LGUCode;
}

let apiAccessToken: string | null = null;

async function invokeResourceApi<T>(body: Record<string, unknown>, token = apiAccessToken): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('resource-api', {
    body,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (error) throw error;
  if (data === null) throw new Error('Resource API returned an empty response');
  return data;
}

export async function authenticateUser(username: string, password: string): Promise<AuthenticatedUser> {
  const result = await invokeResourceApi<{ token: string; user: AuthenticatedUser }>(
    { action: 'login', username, password },
    null,
  );
  apiAccessToken = result.token;
  return result.user;
}

export function startPublicViewerSession(): AuthenticatedUser {
  apiAccessToken = null;
  return { username: 'Viewer', role: 'viewer', agency: 'PDRRMO' };
}

export function clearApiSession() {
  apiAccessToken = null;
}

export async function fetchActivityLogs(): Promise<ActivityLog[]> {
  const rows = await invokeResourceApi<any[]>({ action: 'fetch-activity-logs' });
  return rows.map((row): ActivityLog => ({
    id: row.id,
    type: row.type,
    action: row.action,
    name: row.name,
    agency: row.agency ?? undefined,
    date: row.created_at.slice(0, 10),
    timestamp: Date.parse(row.created_at),
    actorUsername: row.actor_username,
    actorRole: row.actor_role,
  }));
}

export async function recordViewerLogin(): Promise<void> {
  await invokeResourceApi({ action: 'record-viewer-login' }, null);
}

// ─────────────────────────────────────────────
// Type mappers: DB (snake_case) ↔ App (camelCase)
// ─────────────────────────────────────────────

function mapEquipmentFromDB(row: any): Equipment {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    quantity: row.quantity,
    condition: row.condition,
    location: row.location,
    lat: row.lat,
    lng: row.lng,
    agency: row.agency,
    dateAdded: row.date_added,
  };
}

function mapEquipmentToDB(item: Omit<Equipment, 'id' | 'dateAdded'>) {
  return {
    name: item.name,
    type: item.type,
    quantity: item.quantity,
    condition: item.condition,
    location: item.location,
    lat: item.lat,
    lng: item.lng,
    agency: item.agency,
  };
}

function mapVehicleFromDB(row: any): Vehicle {
  return {
    id: row.id,
    plateNumber: row.plate_number || '',
    type: row.type,
    brand: row.brand,
    model: row.model,
    capacity: row.capacity,
    quantity: row.quantity || 1,
    condition: row.condition,
    location: row.location,
    lat: row.lat,
    lng: row.lng,
    agency: row.agency,
    dateAdded: row.date_added,
  };
}

function mapVehicleToDB(item: Omit<Vehicle, 'id' | 'dateAdded'>) {
  return {
    plate_number: item.plateNumber?.trim() ? item.plateNumber.trim() : null,
    type: item.type,
    brand: item.brand,
    model: item.model,
    capacity: item.capacity,
    quantity: item.quantity,
    condition: item.condition,
    location: item.location,
    lat: item.lat,
    lng: item.lng,
    agency: item.agency,
  };
}

function mapPersonnelFromDB(row: any): Personnel {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    agency: row.agency,
    contact: row.contact,
    trainings: row.trainings ?? [],
    status: row.status,
    hadrTeam: row.hadr_team ? (Array.isArray(row.hadr_team) ? row.hadr_team : row.hadr_team.split(', ')).filter(Boolean) : [],
    dateAdded: row.date_added,
  };
}

function mapPersonnelToDB(item: Omit<Personnel, 'id' | 'dateAdded'>) {
  return {
    name: item.name,
    position: item.position,
    agency: item.agency,
    contact: item.contact,
    trainings: item.trainings,
    status: item.status,
    hadr_team: Array.isArray(item.hadrTeam) ? item.hadrTeam.join(', ') : item.hadrTeam,
  };
}

function mapACDVFromDB(row: any, personnel: ACDVPersonnel[]): ACDV {
  return {
    id: row.id,
    organizationName: row.organization_name,
    officeAddress: row.office_address,
    registeredLGU: row.registered_lgu,
    personnel,
    dateAdded: row.date_added,
  };
}

function mapACDVPersonnelFromDB(row: any): ACDVPersonnel {
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    address: row.address,
  };
}

// ─────────────────────────────────────────────
// EQUIPMENT
// ─────────────────────────────────────────────

export async function fetchEquipment(agencyCode?: LGUCode): Promise<Equipment[]> {
  const data = await invokeResourceApi<any[]>({
    action: 'fetch-equipment',
    ...(agencyCode ? { agency: agencyCode } : {}),
  });
  return data.map(mapEquipmentFromDB);
}

export async function insertEquipment(item: Omit<Equipment, 'id' | 'dateAdded'>): Promise<Equipment> {
  const data = await invokeResourceApi<any>({
    action: 'insert-equipment',
    item: mapEquipmentToDB(item),
  });
  return mapEquipmentFromDB(data);
}

export async function updateEquipmentInDB(item: Equipment): Promise<Equipment> {
  const data = await invokeResourceApi<any>({
    action: 'update-equipment',
    id: item.id,
    item: mapEquipmentToDB(item),
  });
  return mapEquipmentFromDB(data);
}

export async function deleteEquipment(id: string): Promise<void> {
  await invokeResourceApi({ action: 'delete-equipment', id });
}

// ─────────────────────────────────────────────
// VEHICLES
// ─────────────────────────────────────────────

export async function fetchVehicles(agencyCode?: LGUCode): Promise<Vehicle[]> {
  const data = await invokeResourceApi<any[]>({
    action: 'fetch-vehicle',
    ...(agencyCode ? { agency: agencyCode } : {}),
  });
  return data.map(mapVehicleFromDB);
}

export async function insertVehicle(item: Omit<Vehicle, 'id' | 'dateAdded'>): Promise<Vehicle> {
  const data = await invokeResourceApi<any>({
    action: 'insert-vehicle',
    item: mapVehicleToDB(item),
  });
  return mapVehicleFromDB(data);
}

export async function updateVehicleInDB(item: Vehicle): Promise<Vehicle> {
  const data = await invokeResourceApi<any>({
    action: 'update-vehicle',
    id: item.id,
    item: mapVehicleToDB(item),
  });
  return mapVehicleFromDB(data);
}

export async function deleteVehicle(id: string): Promise<void> {
  await invokeResourceApi({ action: 'delete-vehicle', id });
}

// ─────────────────────────────────────────────
// PERSONNEL
// ─────────────────────────────────────────────

export async function fetchPersonnel(agencyCode?: LGUCode): Promise<Personnel[]> {
  const data = await invokeResourceApi<any[]>({
    action: 'fetch-personnel',
    ...(agencyCode ? { agency: agencyCode } : {}),
  });
  return data.map(mapPersonnelFromDB);
}

export async function insertPersonnel(item: Omit<Personnel, 'id' | 'dateAdded'>): Promise<Personnel> {
  const data = await invokeResourceApi<any>({
    action: 'insert-personnel',
    item: mapPersonnelToDB(item),
  });
  return mapPersonnelFromDB(data);
}

export async function updatePersonnelInDB(item: Personnel): Promise<Personnel> {
  const data = await invokeResourceApi<any>({
    action: 'update-personnel',
    id: item.id,
    item: mapPersonnelToDB(item),
  });
  return mapPersonnelFromDB(data);
}

export async function deletePersonnel(id: string): Promise<void> {
  await invokeResourceApi({ action: 'delete-personnel', id });
}

// ─────────────────────────────────────────────
// ACDV
// ─────────────────────────────────────────────

export async function fetchACDV(agencyCode?: LGUCode): Promise<ACDV[]> {
  const data = await invokeResourceApi<any[]>({
    action: 'fetch-acdv',
    ...(agencyCode ? { agency: agencyCode } : {}),
  });
  return data.map((row: any) => {
    const personnel = (row.acdv_personnel ?? []).map(mapACDVPersonnelFromDB);
    return mapACDVFromDB(row, personnel);
  });
}

export async function fetchDownloadsData(agencyCode: LGUCode) {
  const data = await invokeResourceApi<{
    equipment: any[];
    vehicles: any[];
    personnel: any[];
    acdvData: any[];
  }>({ action: 'fetch-downloads', agency: agencyCode });
  return {
    equipment: data.equipment.map(mapEquipmentFromDB),
    vehicles: data.vehicles.map(mapVehicleFromDB),
    personnel: data.personnel.map(mapPersonnelFromDB),
    acdvData: data.acdvData.map((row: any) =>
      mapACDVFromDB(row, (row.acdv_personnel ?? []).map(mapACDVPersonnelFromDB))),
  };
}

export async function insertACDV(item: Omit<ACDV, 'id' | 'dateAdded'>): Promise<ACDV> {
  const row = await invokeResourceApi<any>({ action: 'insert-acdv', item });
  return mapACDVFromDB(row, (row.acdv_personnel ?? []).map(mapACDVPersonnelFromDB));
}

export async function updateACDVInDB(item: ACDV): Promise<ACDV> {
  const row = await invokeResourceApi<any>({ action: 'update-acdv', id: item.id, item });
  return mapACDVFromDB(row, (row.acdv_personnel ?? []).map(mapACDVPersonnelFromDB));
}

export async function deleteACDV(id: string): Promise<void> {
  await invokeResourceApi({ action: 'delete-acdv', id });
}
