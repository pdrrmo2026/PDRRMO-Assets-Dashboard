import { useState } from 'react';
import { Equipment, Vehicle, Personnel, ACDV, RIZAL_LGUS, ActivityLog, getPersonnelTrainingLabels } from '../types';

interface DashboardProps {
  equipment: Equipment[];
  vehicles: Vehicle[];
  personnel: Personnel[];
  acdvData: ACDV[];
  isAdmin: boolean;
  isViewer?: boolean;
  activityLogs?: ActivityLog[];
}

export default function Dashboard({ equipment, vehicles, personnel, acdvData, isAdmin, isViewer = false, activityLogs = [] }: DashboardProps) {
  const isLguUser = !isAdmin && !isViewer;
  const [showAllLogsModal, setShowAllLogsModal] = useState(false);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<'all' | 'login' | 'equipment' | 'vehicle' | 'personnel' | 'acdv'>('all');

  const conditionStatuses = ['Good', 'Fair', 'Poor', 'Needs Repair', 'Under Repair'] as const;
  type ConditionStatus = typeof conditionStatuses[number];
  const totalEquipment = equipment.reduce((sum, e) => sum + e.quantity, 0);
  const totalVehicles = vehicles.reduce((sum, v) => sum + (v.quantity || 1), 0);
  const activePersonnel = personnel.filter(p => p.status === 'Active').length;
  const equipmentConditionCounts = equipment.reduce<Record<ConditionStatus, number>>((counts, item) => {
    counts[item.condition] += item.quantity;
    return counts;
  }, { Good: 0, Fair: 0, Poor: 0, 'Needs Repair': 0, 'Under Repair': 0 });
  const vehicleConditionCounts = vehicles.reduce<Record<ConditionStatus, number>>((counts, item) => {
    counts[item.condition] += item.quantity || 1;
    return counts;
  }, { Good: 0, Fair: 0, Poor: 0, 'Needs Repair': 0, 'Under Repair': 0 });

  const allTrainings = personnel.flatMap(getPersonnelTrainingLabels);
  const trainingCounts = allTrainings.reduce((acc, training) => {
    acc[training] = (acc[training] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const topTrainings = Object.entries(trainingCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Synthesize complete historical activity logs (including both created & updated logs)
  const allLogs: ActivityLog[] = (() => {
    // Baseline historical logs from all records
    const fallbackLogs: ActivityLog[] = [
      ...equipment.map((e, idx) => ({ id: `eq-${idx}`, type: 'equipment' as const, action: 'Added' as const, name: e.name.trim(), agency: e.agency, date: e.dateAdded })),
      ...vehicles.map((v, idx) => ({ id: `vh-${idx}`, type: 'vehicle' as const, action: 'Added' as const, name: `${v.brand} ${v.model}`.trim(), agency: v.agency, date: v.dateAdded })),
      ...personnel.map((p, idx) => ({ id: `pe-${idx}`, type: 'personnel' as const, action: 'Added' as const, name: p.name.trim(), agency: p.agency, date: p.dateAdded })),
    ];

    const activityKey = (log: ActivityLog) =>
      `${log.type}_${log.name.trim().toLowerCase()}_${log.agency ?? ''}_${log.date}`;
    const existingAddedLogs = new Set(
      activityLogs.filter(log => log.action === 'Added').map(activityKey),
    );
    const seen = new Set<string>();
    const historicalLogs: ActivityLog[] = [];
    for (const item of fallbackLogs) {
      const key = activityKey(item);
      if (!seen.has(key) && !existingAddedLogs.has(key)) {
        seen.add(key);
        historicalLogs.push(item);
      }
    }
    return [...activityLogs, ...historicalLogs].sort((a, b) =>
      (b.timestamp ?? new Date(b.date).getTime()) - (a.timestamp ?? new Date(a.date).getTime()));
  })();

  // Top 7 most recent logs for widget
  const recentLogs = isLguUser ? allLogs : allLogs.slice(0, 7);

  // Filtered logs for "View All Logs" modal
  const modalFilteredLogs = allLogs.filter(log => {
    const matchType = logTypeFilter === 'all' || log.type === logTypeFilter;
    const matchSearch = !logSearchQuery || 
      (log.name && log.name.toLowerCase().includes(logSearchQuery.toLowerCase())) ||
      (log.agency && log.agency.toLowerCase().includes(logSearchQuery.toLowerCase())) ||
      (log.actorUsername && log.actorUsername.toLowerCase().includes(logSearchQuery.toLowerCase())) ||
      (log.date && log.date.includes(logSearchQuery));
    return matchType && matchSearch;
  });

  // LGU breakdown
  const provinceLguStats = RIZAL_LGUS.map(lgu => {
    const equipmentCount = equipment.filter(item => item.agency === lgu.code).reduce((sum, item) => sum + item.quantity, 0);
    const vehicleCount = vehicles.filter(item => item.agency === lgu.code).reduce((sum, item) => sum + (item.quantity || 1), 0);
    const personnelCount = personnel.filter(item => item.agency === lgu.code).length;
    const acdvCount = acdvData.filter(item => item.registeredLGU === lgu.code).length;
    return {
      ...lgu,
      equipmentCount,
      vehicleCount,
      personnelCount,
      acdvCount,
      totalResources: equipmentCount + vehicleCount + personnelCount + acdvCount,
    };
  });
  const lguStats = provinceLguStats
    .map(lgu => ({
      name: lgu.name.replace('Municipality of ', '').replace('City of ', '').replace('PDRRMO - ', ''),
      type: lgu.type,
      equipment: lgu.equipmentCount,
      vehicles: lgu.vehicleCount,
      personnel: lgu.personnelCount,
    }))
    .filter(lgu => lgu.equipment > 0 || lgu.vehicles > 0 || lgu.personnel > 0);

  const lguDistributionCard = (
    <div className="min-w-0 rounded-xl bg-white p-4 shadow-sm lg:col-span-2">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-800">
        <span>📍</span> LGU Resource Distribution
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">LGU</th>
              <th className="px-2 py-2 text-center text-xs font-semibold text-gray-700">Type</th>
              <th className="px-2 py-2 text-center text-xs font-semibold text-blue-700">🔧 Equipment</th>
              <th className="px-2 py-2 text-center text-xs font-semibold text-green-700">🚗 Vehicles</th>
              <th className="px-2 py-2 text-center text-xs font-semibold text-orange-700">👥 Personnel</th>
              <th className="px-2 py-2 text-center text-xs font-semibold text-gray-700">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {lguStats.map((lgu, index) => (
              <tr key={index} className="hover:bg-gray-50">
                <td className="px-2 py-2 text-xs font-medium text-gray-800">{lgu.name}</td>
                <td className="px-2 py-2 text-center text-xs">
                  <span className={`rounded-full px-2 py-1 text-xs ${
                    lgu.type === 'provincial' ? 'bg-purple-100 text-purple-700' :
                    lgu.type === 'city' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                  }`}>
                    {lgu.type === 'provincial' ? 'Provincial' : lgu.type === 'city' ? 'City' : 'Municipality'}
                  </span>
                </td>
                <td className="px-2 py-2 text-center text-xs font-semibold text-blue-600">{lgu.equipment}</td>
                <td className="px-2 py-2 text-center text-xs font-semibold text-green-600">{lgu.vehicles}</td>
                <td className="px-2 py-2 text-center text-xs font-semibold text-orange-600">{lgu.personnel}</td>
                <td className="px-2 py-2 text-center text-xs font-bold text-gray-800">
                  {lgu.equipment + lgu.vehicles + lgu.personnel}
                </td>
              </tr>
            ))}
            {lguStats.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                  No data available. Add resources to see the distribution.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const lguSummaryCard = (
    <div className="min-w-0 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold text-gray-800">Rizal Province LGU Summary</h2>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">LGU / Response Cluster</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700">Type</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-blue-700">🔧 Equipment</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-green-700">🚗 Vehicles</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-orange-700">👥 Personnel</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-purple-700">🤝 ACDV</th>
              <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {provinceLguStats.map(agency => (
              <tr key={agency.code} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-lg text-sm ${
                      agency.type === 'provincial' ? 'bg-purple-100' :
                      agency.type === 'city' ? 'bg-blue-100' : 'bg-green-100'
                    }`}>
                      {agency.type === 'provincial' ? '🏛️' : agency.type === 'city' ? '🏙️' : '🏘️'}
                    </span>
                    <span className="font-medium text-gray-800">{agency.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={`rounded-full px-2 py-1 text-xs ${
                    agency.type === 'provincial' ? 'bg-purple-100 text-purple-700' :
                    agency.type === 'city' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                  }`}>
                    {agency.type === 'agency' ? 'Response Cluster' : agency.type.charAt(0).toUpperCase() + agency.type.slice(1)}
                  </span>
                </td>
                <td className="px-4 py-3 text-center font-semibold text-blue-600">{agency.equipmentCount}</td>
                <td className="px-4 py-3 text-center font-semibold text-green-600">{agency.vehicleCount}</td>
                <td className="px-4 py-3 text-center font-semibold text-orange-600">{agency.personnelCount}</td>
                <td className="px-4 py-3 text-center font-semibold text-purple-600">{agency.acdvCount}</td>
                <td className="px-4 py-3 text-center font-bold text-gray-800">{agency.totalResources}</td>
              </tr>
            ))}
            <tr className="bg-gray-100 font-bold">
              <td className="px-4 py-3 text-gray-800">PROVINCIAL TOTAL</td>
              <td className="px-4 py-3 text-center">-</td>
              <td className="px-4 py-3 text-center text-blue-600">{provinceLguStats.reduce((sum, item) => sum + item.equipmentCount, 0)}</td>
              <td className="px-4 py-3 text-center text-green-600">{provinceLguStats.reduce((sum, item) => sum + item.vehicleCount, 0)}</td>
              <td className="px-4 py-3 text-center text-orange-600">{provinceLguStats.reduce((sum, item) => sum + item.personnelCount, 0)}</td>
              <td className="px-4 py-3 text-center text-purple-600">{provinceLguStats.reduce((sum, item) => sum + item.acdvCount, 0)}</td>
              <td className="px-4 py-3 text-center text-gray-800">{provinceLguStats.reduce((sum, item) => sum + item.totalResources, 0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  /* Top Trainings */
  const topTrainingsCard = (
    <div className="min-w-0 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-4 flex min-w-0 items-center gap-2 break-words font-semibold leading-tight text-gray-800">
        <span>🎯</span> Top Training Programs
      </h2>
      <div className="space-y-3">
        {topTrainings.map(([training, count], index) => (
          <div key={training} className="flex items-center gap-3">
            <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-600 text-xs font-bold flex items-center justify-center">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium text-gray-700">{training}</p>
              <div className="w-full bg-gray-100 rounded-full h-1.5 mt-1">
                <div
                  className="bg-purple-500 h-1.5 rounded-full"
                  style={{ width: `${(count / personnel.length) * 100}%` }}
                />
              </div>
            </div>
            <span className="text-sm text-gray-500">{count}</span>
          </div>
        ))}
        {topTrainings.length === 0 && (
          <p className="text-gray-400 text-sm text-center py-4">No training data available</p>
        )}
      </div>
    </div>
  );

  /* Recent Activity / Logs */
  const recentActivityCard = (
    <div className="min-w-0 rounded-xl bg-white p-4 shadow-sm flex flex-col justify-between">
      <div>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 break-words text-base font-semibold leading-tight text-gray-800">
            <span>📝</span> Recent Activity & Logs
          </h2>
          <button
            type="button"
            onClick={() => setShowAllLogsModal(true)}
            className="text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 font-semibold px-2.5 py-1 rounded border border-blue-200 transition-colors"
            title="View full history of all logs and edits"
          >
            View All ({allLogs.length})
          </button>
        </div>
        <div className={`space-y-2.5 ${isLguUser ? 'max-h-[280px] overflow-y-auto pr-1' : ''}`}>
          {recentLogs.map((item, index) => (
            <div key={item.id || index} className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors border border-gray-100">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${
                item.type === 'equipment' ? 'bg-blue-100 text-blue-600' :
                item.type === 'vehicle' ? 'bg-green-100 text-green-600' :
                item.type === 'login' ? 'bg-purple-100 text-purple-600' :
                'bg-orange-100 text-orange-600'
              }`}>
                {item.type === 'equipment' ? '🔧' : item.type === 'vehicle' ? '🚗' : item.type === 'login' ? '🔐' : item.type === 'acdv' ? '🤝' : '👤'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-gray-800 truncate">{item.name}</p>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                    item.action === 'Updated' ? 'bg-blue-100 text-blue-700' :
                    item.action === 'Deleted' ? 'bg-red-100 text-red-700' :
                    'bg-green-100 text-green-700'
                  }`}>
                    {item.action || 'Added'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-400 mt-0.5">
                  <span>{item.date}</span>
                  {item.agency && <span>• {item.agency}</span>}
                  {item.actorUsername && item.type !== 'login' && <span>• by {item.actorUsername}</span>}
                  {item.type === 'login' && item.actorRole && <span>• {item.actorRole}</span>}
                </div>
              </div>
            </div>
          ))}
          {recentLogs.length === 0 && (
            <p className="text-gray-400 text-sm text-center py-4">No recent activity</p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Resource Management Dashboard</h1>
          <p className="text-gray-500 mt-1">Province of Rizal - DRRM Resource Overview</p>
        </div>
        <div className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2">
          <span>📅</span>
          <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm p-4 border-l-4 border-blue-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-xs font-medium">Total Equipment</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{totalEquipment}</p>
              <p className="text-xs text-gray-400">{equipment.length} types</p>
            </div>
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-xl">
              🔧
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-gray-100 pt-2 text-[10px] leading-3 text-gray-600">
            {conditionStatuses.map(condition => (
              <span key={condition} className="whitespace-nowrap">
                <span className="font-medium">{condition}:</span> {equipmentConditionCounts[condition]}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4 border-l-4 border-green-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-xs font-medium">Total Vehicles</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{totalVehicles}</p>
            </div>
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center text-xl">
              🚗
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-gray-100 pt-2 text-[10px] leading-3 text-gray-600">
            {conditionStatuses.map(condition => (
              <span key={condition} className="whitespace-nowrap">
                <span className="font-medium">{condition}:</span> {vehicleConditionCounts[condition]}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4 border-l-4 border-orange-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-xs font-medium">Total Personnel</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{personnel.length}</p>
              <p className="text-xs text-green-500">{activePersonnel} active</p>
            </div>
            <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center text-xl">
              👥
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4 border-l-4 border-purple-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-500 text-xs font-medium">Training Programs</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{Object.keys(trainingCounts).length}</p>
              <p className="text-xs text-gray-400">unique trainings</p>
            </div>
            <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center text-xl">
              📚
            </div>
          </div>
        </div>
      </div>

      {isLguUser ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-6">
            {recentActivityCard}
            {lguSummaryCard}
          </div>
          {topTrainingsCard}
        </div>
      ) : (
        <>
          {lguSummaryCard}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-4">
            {lguDistributionCard}
            {topTrainingsCard}
            {recentActivityCard}
          </div>
        </>
      )}

      {/* View All Logs Modal */}
      {showAllLogsModal && (
        <div className="fixed inset-0 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 70 }} onClick={() => setShowAllLogsModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="bg-blue-600 text-white p-6 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <span>📜</span> Complete Activity & Audit Logs
                </h3>
                <p className="text-blue-100 text-xs mt-1">
                  Lahat ng talaan ng na-encode, na-edit, at na-update mula sa nakaraan hanggang ngayon (hindi nawawala ang lumang logs)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllLogsModal(false)}
                className="text-white hover:text-gray-200 text-2xl font-bold leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Filter and Search Bar */}
            <div className="p-4 bg-gray-50 border-b border-gray-200 flex flex-wrap gap-3 items-center justify-between">
              <div className="flex items-center gap-2 flex-wrap">
                {(['all', 'login', 'equipment', 'vehicle', 'personnel', 'acdv'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setLogTypeFilter(tab)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      logTypeFilter === tab
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
                    }`}
                  >
                    {tab === 'all' ? 'Lahat (All Logs)' : tab === 'login' ? '🔐 Login' : tab === 'equipment' ? '🔧 Equipment' : tab === 'vehicle' ? '🚗 Vehicles' : tab === 'acdv' ? '🤝 ACDV' : '👤 Personnel'}
                  </button>
                ))}
              </div>
              <div className="w-full sm:w-64">
                <input
                  type="text"
                  value={logSearchQuery}
                  onChange={e => setLogSearchQuery(e.target.value)}
                  placeholder="Mag-search sa logs..."
                  className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                />
              </div>
            </div>

            {/* Logs List Table */}
            <div className="p-4 overflow-y-auto flex-1 space-y-2">
              {modalFilteredLogs.length === 0 ? (
                <div className="text-center py-8 text-gray-400 text-sm">
                  Walang nakitang logs sa filter na ito.
                </div>
              ) : (
                modalFilteredLogs.map((item, idx) => (
                  <div key={item.id || idx} className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg hover:bg-blue-50/30 transition-colors">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">
                        {item.type === 'equipment' ? '🔧' : item.type === 'vehicle' ? '🚗' : item.type === 'login' ? '🔐' : item.type === 'acdv' ? '🤝' : '👤'}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-gray-800 text-sm">{item.name}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.action === 'Updated' ? 'bg-blue-100 text-blue-700' :
                            item.action === 'Deleted' ? 'bg-red-100 text-red-700' :
                            'bg-green-100 text-green-700'
                          }`}>
                            {item.action || 'Added'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Uri: <span className="capitalize">{item.type}</span> {item.agency ? `• LGU / Agency: ${item.agency}` : ''} {item.actorUsername ? `• By: ${item.actorUsername}${item.actorRole ? ` (${item.actorRole})` : ''}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-2.5 py-1 rounded">
                        📅 {item.date}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
              <span className="text-xs text-gray-500 font-medium">
                Ipinapakita: {modalFilteredLogs.length} sa {allLogs.length} kabuuang talaan (walang nawawala)
              </span>
              <button
                type="button"
                onClick={() => setShowAllLogsModal(false)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Isara (Close)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
