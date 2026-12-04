import { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import Login from './components/Login';
import { Equipment, Vehicle, Personnel, ACDV, TabType, LGUCode, ActivityLog } from './types';
import {
  clearApiSession,
  fetchEquipment, insertEquipment, updateEquipmentInDB, deleteEquipment,
  fetchVehicles, insertVehicle, updateVehicleInDB, deleteVehicle,
  fetchPersonnel, insertPersonnel, updatePersonnelInDB, deletePersonnel,
  fetchACDV, insertACDV, updateACDVInDB, deleteACDV,
  fetchActivityLogs, recordViewerLogin,
} from './lib/db';
import type { AuthenticatedUser } from './lib/db';

const Dashboard = lazy(() => import('./components/Dashboard'));
const EquipmentForm = lazy(() => import('./components/EquipmentForm'));
const VehicleForm = lazy(() => import('./components/VehicleForm'));
const PersonnelForm = lazy(() => import('./components/PersonnelForm'));
const ResourceList = lazy(() => import('./components/ResourceList'));
const GISMap = lazy(() => import('./components/GISMap'));
const AgencyDownloads = lazy(() => import('./components/AgencyDownloads'));
const ACDVForm = lazy(() => import('./components/ACDVForm'));
const ACDVList = lazy(() => import('./components/ACDVList'));

function dedupeItems<T extends { id: string; name?: string }>(items: T[]): T[] {
  const seenId = new Set<string>();
  const seenName = new Set<string>();
  const res: T[] = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    const cleanName = (item.name || '').trim().toLowerCase();
    if (seenId.has(item.id)) continue;
    if (cleanName && seenName.has(cleanName)) continue;
    seenId.add(item.id);
    if (cleanName) seenName.add(cleanName);
    res.push({
      ...item,
      name: item.name ? item.name.trim() : item.name
    });
  }
  return res;
}

function dedupeVehicles(items: Vehicle[]): Vehicle[] {
  const seen = new Set<string>();
  const res: Vehicle[] = [];
  for (const v of items) {
    if (!v || !v.id) continue;
    const key = (v.plateNumber?.trim() || `${v.brand}_${v.model}_${v.agency}`).toLowerCase();
    if (seen.has(v.id) || seen.has(key)) continue;
    seen.add(v.id);
    seen.add(key);
    res.push(v);
  }
  return res;
}

export default function App() {
  // Always require typing username and password when opening the link (do NOT retain session)
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isViewer, setIsViewer] = useState(false);
  const [currentUserLguCode, setCurrentUserLguCode] = useState<LGUCode>('PDRRMO');
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');

  // Clear any previously persisted credentials on mount so users must always type
  useEffect(() => {
    try {
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('currentUser');
      localStorage.removeItem('isAdmin');
      localStorage.removeItem('isViewer');
      localStorage.removeItem('currentUserLguCode');
    } catch {}
  }, []);

  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [acdvData, setACDVData] = useState<ACDV[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [dbOffline, setDbOffline] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ── Load all data from Supabase on login ─────────────────────
  const loadData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const [eq, veh, pers, acdv, logs] = await Promise.all([
        fetchEquipment(),
        fetchVehicles(),
        fetchPersonnel(),
        fetchACDV(),
        fetchActivityLogs(),
      ]);
      setEquipment(dedupeItems(eq));
      setVehicles(dedupeVehicles(veh));
      setPersonnel(dedupeItems(pers));
      setACDVData(acdv);
      setActivityLogs(logs);
      setDbOffline(false);
      setRetryCount(0);
    } catch (err: any) {
      console.error('Failed to load data from Supabase:', err);
      const msg: string = err?.message ?? String(err);
      // All errors are non-blocking — show app with whatever data loaded
      setDbOffline(true);
      setRetryCount(c => c + 1);
      console.warn('[DB] Will auto-retry. Error:', msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    loadData();
  }, [isLoggedIn, loadData]);

  // Auto-retry with exponential backoff (max 10 attempts, up to 60s apart)
  useEffect(() => {
    if (!isLoggedIn || !dbOffline || retryCount === 0 || retryCount > 10) return;
    const delay = Math.min(3000 * retryCount, 60000);
    const timer = setTimeout(() => loadData(true), delay);
    return () => clearTimeout(timer);
  }, [isLoggedIn, dbOffline, retryCount, loadData]);

  // Refresh data when user returns to this browser tab (visibility change)
  useEffect(() => {
    if (!isLoggedIn) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadData(true); // silent refresh
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isLoggedIn, loadData]);

  // ── Auth handlers ─────────────────────────────────────────────
  const handleLogin = async (user: AuthenticatedUser) => {
    if (user.role === 'viewer') await recordViewerLogin();
    setEquipment([]);
    setVehicles([]);
    setPersonnel([]);
    setACDVData([]);
    setActivityLogs([]);
    setCurrentUser(user.username);
    setIsAdmin(user.role === 'admin');
    setIsViewer(user.role === 'viewer');
    setCurrentUserLguCode(user.agency);
    setIsLoading(true);
    setIsLoggedIn(true);
  };

  const handleLogout = () => {
    clearApiSession();
    setIsLoggedIn(false);
    setCurrentUser('');
    setIsAdmin(false);
    setIsViewer(false);
    setCurrentUserLguCode('PDRRMO');
    setEquipment([]);
    setVehicles([]);
    setPersonnel([]);
    setACDVData([]);
    setActivityLogs([]);
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('currentUser');
    localStorage.removeItem('isAdmin');
    localStorage.removeItem('isViewer');
    localStorage.removeItem('currentUserLguCode');
  };

  const recordActivityLocally = (log: ActivityLog) => {
    const actorRole = isAdmin ? 'admin' : isViewer ? 'viewer' : 'lgu';
    setActivityLogs((prev) => [{ ...log, actorUsername: currentUser, actorRole }, ...prev]);
  };

  const addEquipment = async (item: Omit<Equipment, 'id' | 'dateAdded'>) => {
    try {
      const saved = await insertEquipment(item);
      setEquipment((prev) => dedupeItems([saved, ...prev]));
      const newLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'equipment',
        action: 'Added',
        name: saved.name.trim(),
        agency: saved.agency,
        date: saved.dateAdded || new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(newLog);
    } catch (err: any) {
      alert(`Error saving equipment: ` + (err?.message ?? err));
    }
  };

  const addVehicle = async (item: Omit<Vehicle, 'id' | 'dateAdded'>) => {
    try {
      const saved = await insertVehicle(item);
      setVehicles((prev) => dedupeVehicles([saved, ...prev]));
      const newLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'vehicle',
        action: 'Added',
        name: `${saved.brand} ${saved.model}`.trim(),
        agency: saved.agency,
        date: saved.dateAdded || new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(newLog);
    } catch (err: any) {
      alert(`Error saving vehicle: ` + (err?.message ?? err));
    }
  };

  const addPersonnel = async (item: Omit<Personnel, 'id' | 'dateAdded'>) => {
    try {
      const saved = await insertPersonnel(item);
      setPersonnel((prev) => dedupeItems([saved, ...prev]));
      const newLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'personnel',
        action: 'Added',
        name: saved.name.trim(),
        agency: saved.agency,
        date: saved.dateAdded || new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(newLog);
    } catch (err: any) {
      alert(`Error saving personnel: ` + (err?.message ?? err));
    }
  };

  const addACDV = async (item: Omit<ACDV, 'id' | 'dateAdded'>) => {
    try {
      const saved = await insertACDV(item);
      setACDVData((prev) => [saved, ...prev]);
      const newLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'acdv',
        action: 'Added',
        name: saved.organizationName.trim(),
        agency: saved.registeredLGU,
        date: saved.dateAdded || new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(newLog);
    } catch (err: any) {
      alert(`Error saving acdv: ` + (err?.message ?? err));
    }
  };

  // ── Update handlers (save edits to Supabase + record edit in activity logs) ──
  const updateEquipment = async (updatedItem: Equipment) => {
    try {
      const saved = await updateEquipmentInDB(updatedItem);
      setEquipment((prev) => dedupeItems(prev.map((item) => item.id === saved.id ? saved : item)));
      const editLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'equipment',
        action: 'Updated',
        name: saved.name.trim(),
        agency: saved.agency,
        date: new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(editLog);
    } catch (err: any) {
      alert('Error updating equipment: ' + (err?.message ?? err));
    }
  };

  const updateVehicle = async (updatedItem: Vehicle) => {
    try {
      const saved = await updateVehicleInDB(updatedItem);
      setVehicles((prev) => dedupeVehicles(prev.map((item) => item.id === saved.id ? saved : item)));
      const editLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'vehicle',
        action: 'Updated',
        name: `${saved.brand} ${saved.model}`.trim(),
        agency: saved.agency,
        date: new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(editLog);
    } catch (err: any) {
      alert('Error updating vehicle: ' + (err?.message ?? err));
    }
  };

  const updatePersonnel = async (updatedItem: Personnel) => {
    try {
      const saved = await updatePersonnelInDB(updatedItem);
      setPersonnel((prev) => dedupeItems(prev.map((item) => item.id === saved.id ? saved : item)));
      const editLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'personnel',
        action: 'Updated',
        name: saved.name.trim(),
        agency: saved.agency,
        date: new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(editLog);
    } catch (err: any) {
      alert('Error updating personnel: ' + (err?.message ?? err));
    }
  };

  const updateACDV = async (updatedItem: ACDV) => {
    try {
      const saved = await updateACDVInDB(updatedItem);
      setACDVData((prev) => prev.map((item) => item.id === saved.id ? saved : item));
      const editLog: ActivityLog = {
        id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        type: 'acdv',
        action: 'Updated',
        name: saved.organizationName.trim(),
        agency: saved.registeredLGU,
        date: new Date().toISOString().split('T')[0],
        timestamp: Date.now(),
      };
      recordActivityLocally(editLog);
    } catch (err: any) {
      alert('Error updating ACDV: ' + (err?.message ?? err));
    }
  };

  const deleteEquipmentItem = async (id: string) => {
    try {
      const itemToDelete = equipment.find((e) => e.id === id);
      await deleteEquipment(id);
      setEquipment((prev) => prev.filter((item) => item.id !== id));
      if (itemToDelete) {
        const delLog: ActivityLog = {
          id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          type: 'equipment',
          action: 'Deleted',
          name: itemToDelete.name.trim(),
          agency: itemToDelete.agency,
          date: new Date().toISOString().split('T')[0],
          timestamp: Date.now(),
        };
        recordActivityLocally(delLog);
      }
    } catch (err: any) {
      alert('Error deleting equipment: ' + (err?.message ?? err));
    }
  };

  const deleteVehicleItem = async (id: string) => {
    try {
      const itemToDelete = vehicles.find((v) => v.id === id);
      await deleteVehicle(id);
      setVehicles((prev) => prev.filter((item) => item.id !== id));
      if (itemToDelete) {
        const delLog: ActivityLog = {
          id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          type: 'vehicle',
          action: 'Deleted',
          name: `${itemToDelete.brand} ${itemToDelete.model}`.trim(),
          agency: itemToDelete.agency,
          date: new Date().toISOString().split('T')[0],
          timestamp: Date.now(),
        };
        recordActivityLocally(delLog);
      }
    } catch (err: any) {
      alert('Error deleting vehicle: ' + (err?.message ?? err));
    }
  };

  const deletePersonnelItem = async (id: string) => {
    try {
      const itemToDelete = personnel.find((p) => p.id === id);
      await deletePersonnel(id);
      setPersonnel((prev) => prev.filter((item) => item.id !== id));
      if (itemToDelete) {
        const delLog: ActivityLog = {
          id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          type: 'personnel',
          action: 'Deleted',
          name: itemToDelete.name.trim(),
          agency: itemToDelete.agency,
          date: new Date().toISOString().split('T')[0],
          timestamp: Date.now(),
        };
        recordActivityLocally(delLog);
      }
    } catch (err: any) {
      alert('Error deleting personnel: ' + (err?.message ?? err));
    }
  };

  const deleteACDVItem = async (id: string) => {
    try {
      const itemToDelete = acdvData.find((a) => a.id === id);
      await deleteACDV(id);
      setACDVData((prev) => prev.filter((item) => item.id !== id));
      if (itemToDelete) {
        const delLog: ActivityLog = {
          id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          type: 'acdv',
          action: 'Deleted',
          name: itemToDelete.organizationName.trim(),
          agency: itemToDelete.registeredLGU,
          date: new Date().toISOString().split('T')[0],
          timestamp: Date.now(),
        };
        recordActivityLocally(delLog);
      }
    } catch (err: any) {
      alert('Error deleting ACDV: ' + (err?.message ?? err));
    }
  };

  // ── Render ─────────────────────────────────────────────────────
  const renderContent = () => {
    if (isLoading && equipment.length === 0 && vehicles.length === 0 && personnel.length === 0) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '256px', gap: '16px' }}>
          <div className="spinner" />
          <p style={{ color: '#6b7280', fontSize: '18px' }}>Loading data from database...</p>
        </div>
      );
    }

    switch (activeTab) {
      case 'dashboard':
        return <Dashboard equipment={equipment} vehicles={vehicles} personnel={personnel} acdvData={acdvData} isAdmin={isAdmin} isViewer={isViewer} activityLogs={activityLogs} />;
      case 'equipment-form':
        return <EquipmentForm onSubmit={addEquipment} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} />;
      case 'vehicle-form':
        return <VehicleForm onSubmit={addVehicle} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} />;
      case 'personnel-form':
        return <PersonnelForm onSubmit={addPersonnel} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} />;
      case 'equipment-list':
        return <ResourceList type="equipment" data={equipment} onUpdate={updateEquipment} onDelete={deleteEquipmentItem} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} isViewer={isViewer} />;
      case 'vehicle-list':
        return <ResourceList type="vehicles" data={vehicles} onUpdate={updateVehicle} onDelete={deleteVehicleItem} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} isViewer={isViewer} />;
      case 'personnel-list':
        return <ResourceList type="personnel" data={personnel} onUpdate={updatePersonnel} onDelete={deletePersonnelItem} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} isViewer={isViewer} />;
      case 'gis-map':
        return isAdmin
          ? <GISMap equipment={equipment} vehicles={vehicles} personnel={personnel} acdvData={acdvData} />
          : <Dashboard equipment={equipment} vehicles={vehicles} personnel={personnel} acdvData={acdvData} isAdmin={isAdmin} isViewer={isViewer} activityLogs={activityLogs} />;
      case 'agency-downloads':
        return (
          <AgencyDownloads
            equipment={equipment}
            vehicles={vehicles}
            personnel={personnel}
            acdvData={acdvData}
            currentUserLguCode={currentUserLguCode}
            isAdmin={isAdmin}
            isViewer={isViewer}
            onEquipmentUpdate={updateEquipment}
            onEquipmentDelete={deleteEquipmentItem}
            onVehicleUpdate={updateVehicle}
            onVehicleDelete={deleteVehicleItem}
            onPersonnelUpdate={updatePersonnel}
            onPersonnelDelete={deletePersonnelItem}
            onACDVUpdate={updateACDV}
            onACDVDelete={deleteACDVItem}
          />
        );
      case 'acdv-form':
        return <ACDVForm onSubmit={addACDV} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} />;
      case 'acdv-list':
        return <ACDVList acdvData={acdvData} onUpdate={updateACDV} onDelete={deleteACDVItem} currentUserLguCode={currentUserLguCode} isAdmin={isAdmin} isViewer={isViewer} />;
      default:
        return <Dashboard equipment={equipment} vehicles={vehicles} personnel={personnel} acdvData={acdvData} isAdmin={isAdmin} isViewer={isViewer} />;
    }
  };

  if (!isLoggedIn) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div className="app-layout">
      {/* Mobile hamburger button */}
      <button
        className="hamburger-btn"
        onClick={() => setSidebarOpen(true)}
        aria-label="Open menu"
      >
        ☰
      </button>

      {/* Sidebar overlay (mobile) */}
      <div
        className={`sidebar-overlay${sidebarOpen ? ' open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <Sidebar
        activeTab={activeTab}
        setActiveTab={(tab) => { setActiveTab(tab); setSidebarOpen(false); }}
        currentUser={currentUser}
        isAdmin={isAdmin}
        isViewer={isViewer}
        onLogout={handleLogout}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main-content">
        {/* Non-blocking DB offline banner — auto-retrying in background */}
        {dbOffline && !isLoading && (
          <div style={{
            background: '#fff7ed', borderBottom: '2px solid #fed7aa',
            padding: '10px 20px', display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px',
            fontSize: '13px', color: '#92400e'
          }}>
            <span>
              ⚠️ <strong>Database connection issue.</strong>&nbsp;
              {retryCount <= 5
                ? `Auto-retrying... (attempt ${retryCount}/5). Dashboard shows last loaded data.`
                : 'Could not reach database. Check your internet or Supabase project status.'}
            </span>
            <button
              onClick={() => loadData()}
              style={{ padding: '4px 16px', background: '#ea580c', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '12px' }}
            >
              🔄 Retry Now
            </button>
          </div>
        )}
        <div style={{ padding: '24px' }}>
          <Suspense fallback={<div className="text-center py-12 text-gray-500">Loading page...</div>}>
            {renderContent()}
          </Suspense>
        </div>
      </main>
    </div>
  );
}
