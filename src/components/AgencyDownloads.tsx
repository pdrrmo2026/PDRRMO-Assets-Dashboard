import { useEffect, useRef, useState } from 'react';
import { Equipment, Vehicle, Personnel, ACDV, LGUCode, RIZAL_LGUS, HADR_TEAMS, getPersonnelTrainingLabels } from '../types';
import { fetchDownloadsData } from '../lib/db';

let html2pdfImport: Promise<typeof import('html2pdf.js')> | undefined;

function loadHtml2pdf() {
  if (!html2pdfImport) {
    html2pdfImport = import('html2pdf.js').catch(error => {
      html2pdfImport = undefined;
      throw error;
    });
  }
  return html2pdfImport;
}

type DownloadReportType = 'all' | 'equipment' | 'vehicles' | 'personnel' | 'acdv' | 'hadr_team';
const AGENCY_ORDER = new Map<LGUCode, number>(RIZAL_LGUS.map((lgu, index) => [lgu.code, index]));

interface AgencyDownloadsProps {
  equipment: Equipment[];
  vehicles: Vehicle[];
  personnel: Personnel[];
  acdvData: ACDV[];
  currentUserLguCode: LGUCode;
  isAdmin: boolean;
  isViewer?: boolean;
}

export default function AgencyDownloads({
  equipment: initialEquipment,
  vehicles: initialVehicles,
  personnel: initialPersonnel,
  acdvData: initialACDVData,
  currentUserLguCode,
  isAdmin,
  isViewer,
}: AgencyDownloadsProps) {
  useEffect(() => {
    void loadHtml2pdf().catch(error => {
      setExportError(error instanceof Error ? error.message : String(error));
    });
  }, []);

  const isLguUser = !isAdmin && !isViewer;
  const defaultAgencyCode = isLguUser ? currentUserLguCode : 'all';
  const [selectedAgency, setSelectedAgency] = useState<string>(defaultAgencyCode);
  const [selectedData, setSelectedData] = useState<{
    agencyCode: LGUCode;
    equipment: Equipment[];
    vehicles: Vehicle[];
    personnel: Personnel[];
    acdvData: ACDV[];
  } | null>(null);
  const [isLoadingAgency, setIsLoadingAgency] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const [exportError, setExportError] = useState('');
  const selectionRequestId = useRef(0);
  const selectedAgencyCode = selectedAgency;

  const handleAgencyChange = async (agencyCode: string) => {
    setSelectedAgency(agencyCode);
    setSelectionError('');
    if (!isLguUser || agencyCode === currentUserLguCode || agencyCode === 'all') {
      selectionRequestId.current += 1;
      setIsLoadingAgency(false);
      return;
    }

    const agency = RIZAL_LGUS.find(lgu => lgu.code === agencyCode);
    if (!agency) {
      setSelectionError('Invalid agency selected.');
      return;
    }

    const requestId = ++selectionRequestId.current;
    setSelectedData(null);
    setIsLoadingAgency(true);
    try {
      const data = await fetchDownloadsData(agency.code);
      if (requestId === selectionRequestId.current) {
        setSelectedData({ agencyCode: agency.code, ...data });
      }
    } catch (error) {
      if (requestId === selectionRequestId.current) {
        setSelectionError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (requestId === selectionRequestId.current) setIsLoadingAgency(false);
    }
  };

  const handleClearSelectedAgency = () => {
    selectionRequestId.current += 1;
    setSelectedAgency(defaultAgencyCode);
    setSelectedData(null);
    setSelectionError('');
    setIsLoadingAgency(false);
  };

  const selectedDataMatches = selectedData?.agencyCode === selectedAgencyCode;
  const sourceEquipment = selectedDataMatches ? selectedData.equipment :
    isLguUser && selectedAgencyCode !== currentUserLguCode ? [] : initialEquipment;
  const sourceVehicles = selectedDataMatches ? selectedData.vehicles :
    isLguUser && selectedAgencyCode !== currentUserLguCode ? [] : initialVehicles;
  const sourcePersonnel = selectedDataMatches ? selectedData.personnel :
    isLguUser && selectedAgencyCode !== currentUserLguCode ? [] : initialPersonnel;
  const sourceACDVData = selectedDataMatches ? selectedData.acdvData :
    isLguUser && selectedAgencyCode !== currentUserLguCode ? [] : initialACDVData;
  const sortByAgency = <T,>(items: T[], getAgency: (item: T) => LGUCode): T[] => {
    if (!isAdmin && !isViewer) return items;
    return [...items].sort((a, b) =>
      (AGENCY_ORDER.get(getAgency(a)) ?? 0) - (AGENCY_ORDER.get(getAgency(b)) ?? 0));
  };
  const equipment = sortByAgency(
    selectedAgencyCode === 'all' ? sourceEquipment : sourceEquipment.filter(item => item.agency === selectedAgencyCode),
    item => item.agency,
  );
  const vehicles = sortByAgency(
    selectedAgencyCode === 'all' ? sourceVehicles : sourceVehicles.filter(item => item.agency === selectedAgencyCode),
    item => item.agency,
  );
  const personnel = sortByAgency(
    selectedAgencyCode === 'all' ? sourcePersonnel : sourcePersonnel.filter(item => item.agency === selectedAgencyCode),
    item => item.agency,
  );
  const acdvData = sortByAgency(
    selectedAgencyCode === 'all' ? sourceACDVData : sourceACDVData.filter(item => item.registeredLGU === selectedAgencyCode),
    item => item.registeredLGU,
  );

  // Helper: get full municipality/LGU name from code
  const getMunicipalityName = (code: string) => {
    const lgu = RIZAL_LGUS.find(l => l.code === code);
    return lgu ? lgu.name : code;
  };

  // Group data by agency
  const getAgencyStats = () => {
    return RIZAL_LGUS.map(lgu => {
      const eqCount = equipment.filter(e => e.agency === lgu.code).reduce((sum, e) => sum + e.quantity, 0);
      const vCount = vehicles.filter(v => v.agency === lgu.code).reduce((sum, v) => sum + (v.quantity || 1), 0);
      const pCount = personnel.filter(p => p.agency === lgu.code).length;
      const acdvCount = acdvData.filter(a => a.registeredLGU === lgu.code).length;
      return {
        ...lgu,
        equipmentCount: eqCount,
        vehicleCount: vCount,
        personnelCount: pCount,
        acdvCount: acdvCount,
        totalResources: eqCount + vCount + pCount + acdvCount,
      };
    });
  };

  const agencyStats = getAgencyStats().filter(agency => selectedAgencyCode === 'all' || agency.code === selectedAgencyCode);
  const totalResourceCount =
    equipment.reduce((sum, item) => sum + item.quantity, 0) +
    vehicles.reduce((sum, item) => sum + (item.quantity || 1), 0) +
    personnel.length +
    acdvData.length;
  const hadrTeamMemberCount = personnel.filter(person => (person.hadrTeam || []).length > 0).length;

  const getReportRows = (agencyCode: string, reportType: DownloadReportType) => {
    const rows: string[][] = [];

    if (reportType === 'all' || reportType === 'equipment') {
      const filteredEquipment = agencyCode === 'all'
        ? equipment
        : equipment.filter(e => e.agency === agencyCode);

      if (filteredEquipment.length > 0) {
        rows.push(['=== EQUIPMENT INVENTORY ===']);
        rows.push(['Name', 'Type', 'Quantity', 'Condition', 'Location', 'Agency', 'Coordinates', 'Date Added', 'Municipality']);
        filteredEquipment.forEach(e => {
          rows.push([e.name, e.type, e.quantity.toString(), e.condition, e.location, e.agency, `${e.lat}, ${e.lng}`, e.dateAdded, getMunicipalityName(e.agency)]);
        });
        rows.push([]);
      }
    }

    if (reportType === 'all' || reportType === 'vehicles') {
      const filteredVehicles = agencyCode === 'all'
        ? vehicles
        : vehicles.filter(v => v.agency === agencyCode);

      if (filteredVehicles.length > 0) {
        rows.push(['=== VEHICLE INVENTORY ===']);
        rows.push(['Plate Number', 'Type', 'Brand', 'Model', 'Capacity', 'Quantity', 'Condition', 'Location', 'Agency', 'Date Added', 'Municipality']);
        filteredVehicles.forEach(v => {
          rows.push([v.plateNumber, v.type, v.brand, v.model, v.capacity, (v.quantity || 1).toString(), v.condition, v.location, v.agency, v.dateAdded, getMunicipalityName(v.agency)]);
        });
        rows.push([]);
      }
    }

    if (reportType === 'all' || reportType === 'personnel') {
      const filteredPersonnel = agencyCode === 'all'
        ? personnel
        : personnel.filter(p => p.agency === agencyCode);

      if (filteredPersonnel.length > 0) {
        rows.push(['=== PERSONNEL DIRECTORY ===']);
        rows.push(['Name', 'Position', 'Contact', 'Status', 'Agency', 'Trainings', 'HADR Team', 'Date Added', 'Municipality']);
        filteredPersonnel.forEach(p => {
          rows.push([p.name, p.position, p.contact, p.status, p.agency, getPersonnelTrainingLabels(p).join('; '), (p.hadrTeam || []).join('; '), p.dateAdded, getMunicipalityName(p.agency)]);
        });
        rows.push([]);
      }
    }

    if (reportType === 'all' || reportType === 'hadr_team') {
      const filteredPersonnel = agencyCode === 'all'
        ? personnel
        : personnel.filter(p => p.agency === agencyCode);

      if (filteredPersonnel.length > 0 || reportType === 'hadr_team') {
        rows.push(['=== HADR TEAM TRAINING REPORT ===']);
        rows.push(['HADR Team', 'Rizal PDRRMO/PDRRMC Personnel Trained', 'Personnel Trained (LGU)', 'LGUs Trained']);
        HADR_TEAMS.forEach(team => {
          const personnelInTeam = filteredPersonnel.filter(p => (p.hadrTeam || []).includes(team));
          const pdrrmcAgencies = ['PDRRMO', 'BFP_RIZAL', 'PCG_RIZAL', 'IB_80TH', 'PNP_RIZAL', 'DPWH_DEO1', 'DPWH_DEO2'];
          const pdrrmcPersonnel = personnelInTeam.filter(p => pdrrmcAgencies.includes(p.agency));
          const lguPersonnel = personnelInTeam.filter(p => !pdrrmcAgencies.includes(p.agency));

          const pdrrmcCount = pdrrmcPersonnel.length;
          const lguCount = lguPersonnel.length;
          const lgusTrained = new Set(lguPersonnel.map(p => p.agency)).size;

          if (personnelInTeam.length > 0 || reportType === 'hadr_team') {
            rows.push([team, pdrrmcCount.toString(), lguCount.toString(), lgusTrained.toString()]);
          }
        });
        rows.push([]);
      }
    }

    if (reportType === 'all' || reportType === 'acdv') {
      const filteredACDV = agencyCode === 'all'
        ? acdvData
        : acdvData.filter(a => a.registeredLGU === agencyCode);

      if (filteredACDV.length > 0) {
        rows.push(['=== ACCREDITED COMMUNITY DISASTER VOLUNTEERS (ACDV) ===']);
        rows.push(['Organization', 'Office Address', 'Registered LGU', 'Personnel Count', 'Personnel Details', 'Municipality']);
        filteredACDV.forEach(a => {
          const personnelDetails = a.personnel.map(p => `${p.name} (${p.age}, ${p.gender}) - ${p.address}`).join(' | ');
          rows.push([a.organizationName, a.officeAddress, a.registeredLGU, a.personnel.length.toString(), personnelDetails, getMunicipalityName(a.registeredLGU)]);
        });
      }
    }

    if (rows.length === 0) {
      rows.push(['No data available for the selected criteria']);
    }

    return rows;
  };

  const getFileName = (agencyCode: string, extension: string) => {
    const agencyName = RIZAL_LGUS.find(l => l.code === agencyCode)?.name || 'All_Agencies';
    const timestamp = new Date().toISOString().split('T')[0];
    return `DRRM_Resources_${agencyName.replace(/[^a-zA-Z0-9]/g, '_')}_${timestamp}.${extension}`;
  };

  const generateCSV = (agencyCode: string, reportType: DownloadReportType) => {
    setExportError('');
    const csvContent = getReportRows(agencyCode, reportType)
      .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = getFileName(agencyCode, 'csv');
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const generateExcel = async (agencyCode: string, reportType: DownloadReportType) => {
    setExportError('');
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(agencyCode === 'all' ? 'All Agencies' : 'Resources');
      worksheet.addRows(getReportRows(agencyCode, reportType));
      const file = await workbook.xlsx.writeBuffer();
      const blob = new Blob([file], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = getFileName(agencyCode, 'xlsx');
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error));
    }
  };

  const generatePDF = (agencyCode: string, output: 'download' | 'print-preview', reportType: DownloadReportType) => {
    setExportError('');
    const agencyName = RIZAL_LGUS.find(l => l.code === agencyCode)?.name || 'All Agencies';
    const timestamp = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    const filteredEquipment = agencyCode === 'all' ? equipment : equipment.filter(e => e.agency === agencyCode);
    const filteredVehicles = agencyCode === 'all' ? vehicles : vehicles.filter(v => v.agency === agencyCode);
    const filteredPersonnel = agencyCode === 'all' ? personnel : personnel.filter(p => p.agency === agencyCode);
    const filteredACDV = agencyCode === 'all' ? acdvData : acdvData.filter(a => a.registeredLGU === agencyCode);

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>DRRM Resource Report - ${agencyName}</title>
        <style>
          @page { size: 8.5in 11in; margin: 0.5in; }
          body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.4; color: #000; }
          
          /* Official Letterhead */
          .letterhead {
            text-align: center;
            border-bottom: 3px double #000;
            padding-bottom: 15px;
            margin-bottom: 20px;
          }
          .letterhead-text {
            flex: 1;
            text-align: center;
          }
          .letterhead-text .republic {
            font-size: 11pt;
            text-transform: uppercase;
            margin-bottom: 2px;
          }
          .letterhead-text .office-name {
            font-size: 14pt;
            font-weight: bold;
            text-transform: uppercase;
            margin-bottom: 2px;
          }
          .letterhead-text .location {
            font-size: 11pt;
            margin-bottom: 2px;
          }
          .letterhead-text .contact {
            font-size: 10pt;
            margin-bottom: 2px;
          }
          .letterhead-text .email {
            font-size: 10pt;
            color: #000;
          }
          .office-title {
            text-align: center;
            font-size: 13pt;
            font-weight: bold;
            text-transform: uppercase;
            margin-top: 15px;
            padding-top: 10px;
            border-top: 1px solid #000;
          }
          
          /* Report Content */
          .report-title {
            text-align: center;
            font-size: 16pt;
            font-weight: bold;
            margin: 20px 0 10px 0;
            text-transform: uppercase;
          }
          .report-subtitle {
            text-align: center;
            font-size: 12pt;
            margin-bottom: 20px;
          }
          .report-meta {
            text-align: right;
            font-size: 11pt;
            margin-bottom: 15px;
          }
          
          /* Tables */
          h2 { 
            font-size: 13pt; 
            font-weight: bold; 
            margin-top: 20px; 
            margin-bottom: 10px;
            text-transform: uppercase;
            border-bottom: 1px solid #000;
            padding-bottom: 5px;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin-top: 10px;
            font-size: 10pt;
          }
          th, td { 
            border: 1px solid #333; 
            padding: 6px 8px; 
            text-align: left; 
          }
          th { 
            background-color: #e5e5e5; 
            font-weight: bold;
            text-transform: uppercase;
            font-size: 9pt;
          }
          tr:nth-child(even) { background-color: #f9f9f9; }
          
          /* Badges */
          .badge { 
            padding: 2px 6px; 
            border-radius: 3px; 
            font-size: 9pt; 
            font-weight: bold;
            display: inline-block;
          }
          .badge-good { background: #c6efce; color: #006100; }
          .badge-fair { background: #ffeb9c; color: #9c5700; }
          .badge-poor { background: #ffc7ce; color: #9c0006; }
          .badge-repair { background: #f4b084; color: #000; }
          .badge-under-repair { background: #bdd7ee; color: #000; }
          .badge-active { background: #c6efce; color: #006100; }
          .badge-leave { background: #ffeb9c; color: #9c5700; }
          .badge-deployed { background: #bdd7ee; color: #000; }
          
          /* Footer */
          .footer {
            margin-top: 30px;
            text-align: center;
            font-size: 9pt;
            border-top: 1px solid #ccc;
            padding-top: 10px;
          }
          
          }
          
          /* Preview controls */
          .print-controls {
            text-align: right;
            margin-bottom: 20px;
            padding: 15px;
            background: #f3f4f6;
            border-radius: 8px;
            display: flex;
            justify-content: flex-end;
            gap: 10px;
          }
          .btn-print {
            background-color: #dc2626;
            color: white;
            border: none;
            padding: 10px 20px;
            border-radius: 6px;
            font-weight: bold;
            cursor: pointer;
            font-size: 14px;
          }
          .btn-print:hover { background-color: #b91c1c; }

          @media print { 
            body { padding: 0; } 
            .letterhead { page-break-after: avoid; }
            table { page-break-inside: auto; }
            tr { page-break-inside: avoid; page-break-after: auto; }
            .print-controls { display: none !important; }
          }
        </style>
      </head>
      <body>
        ${output === 'print-preview'
          ? '<div class="print-controls"><button class="btn-print" onclick="window.print()">🖨️ Print Report</button></div>'
          : ''}
        <!-- Official Letterhead -->
        <div class="letterhead">
          <div class="letterhead-text">
            <div class="republic">Republic of the Philippines</div>
            <div class="office-name">Rizal Provincial Government</div>
            <div class="location">Antipolo City, Province of Rizal</div>
            <div class="contact">Telefax: 8571-4375/ 82563000</div>
            <div class="email">Email add:pdrrmo@rizalprovincialgov.ph</div>
          </div>
          <div class="office-title">Office of the Rizal Provincial Disaster Risk Reduction and Management Officer</div>
        </div>

        <!-- Report Content -->
        <div class="report-title">DRRM Resource Management Report</div>
        <div class="report-subtitle">${agencyName}</div>
        <div class="report-meta">Date Generated: ${timestamp}</div>

        ${reportType === 'all' || reportType === 'equipment' ? `
        <h2>🔧 Equipment Inventory</h2>
        ${filteredEquipment.length > 0 ? `
        <table>
          <thead>
            <tr><th>Equipment Name</th><th>Type</th><th>Qty</th><th>Condition</th><th>Location</th><th>Municipality</th></tr>
          </thead>
          <tbody>
            ${filteredEquipment.map(e => `
              <tr>
                <td>${e.name}</td>
                <td>${e.type}</td>
                <td>${e.quantity}</td>
                <td><span class="badge badge-${e.condition.toLowerCase().replace(' ', '-')}">${e.condition}</span></td>
                <td>${e.location}</td>
                <td>${getMunicipalityName(e.agency)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        ` : '<p>No equipment records found.</p>'}
        ` : ''}

        ${reportType === 'all' || reportType === 'vehicles' ? `
        <h2>🚗 Vehicle Inventory</h2>
        ${filteredVehicles.length > 0 ? `
        <table>
          <thead>
            <tr><th>Plate Number</th><th>Type</th><th>Brand/Model</th><th>Qty</th><th>Condition</th><th>Location</th><th>Municipality</th></tr>
          </thead>
          <tbody>
            ${filteredVehicles.map(v => `
              <tr>
                <td>${v.plateNumber}</td>
                <td>${v.type}</td>
                <td>${v.brand} ${v.model}</td>
                <td>${v.quantity || 1}</td>
                <td><span class="badge badge-${v.condition.toLowerCase().replace(' ', '-')}">${v.condition}</span></td>
                <td>${v.location}</td>
                <td>${getMunicipalityName(v.agency)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        ` : '<p>No vehicle records found.</p>'}
        ` : ''}

        ${reportType === 'all' || reportType === 'personnel' ? `
        <h2>👥 Personnel Directory</h2>
        ${filteredPersonnel.length > 0 ? `
        <table>
          <thead>
            <tr><th>Name</th><th>Position</th><th>Contact</th><th>Status</th><th>Trainings</th><th>Municipality</th></tr>
          </thead>
          <tbody>
            ${filteredPersonnel.map(p => `
              <tr>
                <td>${p.name}</td>
                <td>${p.position}</td>
                <td>${p.contact}</td>
                <td><span class="badge badge-${p.status.toLowerCase().replace(' ', '-')}">${p.status}</span></td>
                <td>${getPersonnelTrainingLabels(p).join(', ')}</td>
                <td>${getMunicipalityName(p.agency)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        ` : '<p>No personnel records found.</p>'}
        ` : ''}

        ${reportType === 'all' || reportType === 'hadr_team' ? `
        <h2>🛡️ HADR Team Training Report</h2>
        <table>
          <thead>
            <tr>
              <th>HADR Team</th>
              <th>Rizal PDRRMO/PDRRMC Personnel Trained</th>
              <th>Personnel Trained (LGU)</th>
              <th>LGUs Trained</th>
            </tr>
          </thead>
          <tbody>
            ${HADR_TEAMS.map(team => {
      const personnelInTeam = filteredPersonnel.filter(p => (p.hadrTeam || []).includes(team));
      const pdrrmcAgencies = ['PDRRMO', 'BFP_RIZAL', 'PCG_RIZAL', 'IB_80TH', 'PNP_RIZAL', 'DPWH_DEO1', 'DPWH_DEO2'];
      const pdrrmcPersonnel = personnelInTeam.filter(p => pdrrmcAgencies.includes(p.agency));
      const lguPersonnel = personnelInTeam.filter(p => !pdrrmcAgencies.includes(p.agency));

      const pdrrmcCount = pdrrmcPersonnel.length;
      const lguCount = lguPersonnel.length;
      const lgusTrained = new Set(lguPersonnel.map(p => p.agency)).size;

      if (personnelInTeam.length === 0 && reportType !== 'hadr_team') return '';
      return `
                <tr>
                  <td>${team}</td>
                  <td>${pdrrmcCount}</td>
                  <td>${lguCount}</td>
                  <td>${lgusTrained}</td>
                </tr>
              `;
    }).join('')}
          </tbody>
        </table>
        ` : ''}

        ${reportType === 'all' || reportType === 'acdv' ? `
        <h2>🤝 Accredited Community Disaster Volunteers (ACDV)</h2>
        ${filteredACDV.length > 0 ? `
        <table>
          <thead>
            <tr><th>Organization</th><th>Office Address</th><th>Registered LGU</th><th>Members</th><th>Municipality</th></tr>
          </thead>
          <tbody>
            ${filteredACDV.map(a => `
              <tr>
                <td>${a.organizationName}</td>
                <td>${a.officeAddress}</td>
                <td>${a.registeredLGU}</td>
                <td>${a.personnel.length}</td>
                <td>${getMunicipalityName(a.registeredLGU)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        
        <h3>ACDV Personnel Details</h3>
        ${filteredACDV.map(a => `
          <h4>${a.organizationName}</h4>
          <table>
            <thead>
              <tr><th>Name</th><th>Age</th><th>Gender</th><th>Address</th></tr>
            </thead>
            <tbody>
              ${a.personnel.map(p => `
                <tr>
                  <td>${p.name}</td>
                  <td>${p.age}</td>
                  <td>${p.gender}</td>
                  <td>${p.address}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `).join('')}
        ` : '<p>No ACDV records found.</p>'}
        ` : ''}

        <div class="footer">
          <p><strong>PDRRMO - Province of Rizal</strong></p>
          <p>This document is system-generated and intended for official use only.</p>
          <p>© Rizal Provincial Government - All Rights Reserved</p>
        </div>
      </body>
      </html>
    `;

    if (output === 'print-preview') {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        setExportError('Allow pop-ups to preview and print the PDF report.');
        return;
      }
      printWindow.document.write(htmlContent);
      printWindow.document.close();
      printWindow.focus();
      return;
    }

    const reportDocument = new DOMParser().parseFromString(htmlContent, 'text/html');
    const styleSource = document.createElement('style');
    styleSource.textContent = reportDocument.querySelector('style')?.textContent ?? '';
    document.head.append(styleSource);
    const scopeRules = (rules: CSSRuleList): string => Array.from(rules).map(rule => {
      if (rule instanceof CSSStyleRule) {
        const selectors = rule.selectorText.split(',').map(selector => {
          const trimmed = selector.trim();
          return trimmed === 'body' || trimmed === 'html' ? '.pdf-report-root' : `.pdf-report-root ${trimmed}`;
        });
        return `${selectors.join(', ')} { ${rule.style.cssText} }`;
      }
      if (rule instanceof CSSMediaRule) return `@media ${rule.conditionText} { ${scopeRules(rule.cssRules)} }`;
      return rule.cssText;
    }).join('\n');
    const scopedStyles = styleSource.sheet ? scopeRules(styleSource.sheet.cssRules) : '';
    styleSource.remove();
    const reportContainer = document.createElement('div');
    reportContainer.className = 'pdf-report-root';
    reportContainer.innerHTML = reportDocument.body.innerHTML;
    const reportStyle = document.createElement('style');
    reportStyle.textContent = scopedStyles;
    reportContainer.prepend(reportStyle);
    document.body.append(reportContainer);
    void loadHtml2pdf()
      .then(({ default: html2pdf }) => html2pdf()
        .set({
          filename: getFileName(agencyCode, 'pdf'),
          margin: 0.5,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 1.5, useCORS: true },
          jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        })
        .from(reportContainer)
        .save())
      .then(() => {
        reportContainer.remove();
      })
      .catch(error => {
        setExportError(error instanceof Error ? error.message : String(error));
        reportContainer.remove();
      });
  };

  const renderExportActions = (agencyCode: string, reportType: DownloadReportType, compact = false, includePrint = false, cardLayout = false) => {
    const canDownloadFiles = !isLguUser || agencyCode === currentUserLguCode;
    const actionButtonClass = cardLayout
      ? 'inline-flex min-w-0 w-full min-h-8 items-center justify-center gap-1 px-1 text-[10px] leading-none text-center whitespace-nowrap rounded border border-black bg-white text-black hover:bg-gray-100'
      : `inline-flex ${compact ? 'w-36' : 'w-40'} min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded border border-black bg-white text-black hover:bg-gray-100`;
    return (
      <div className={cardLayout
        ? 'grid grid-cols-2 gap-1'
        : `flex flex-wrap justify-center gap-2 ${compact ? 'text-xs' : ''}`}>
      {!isViewer && canDownloadFiles && (
        <>
          <button onClick={() => generateCSV(agencyCode, reportType)} className={actionButtonClass}>
            Download CSV
          </button>
          <button onClick={() => void generateExcel(agencyCode, reportType)} className={actionButtonClass}>
            Download Excel
          </button>
          <button onClick={() => generatePDF(agencyCode, 'download', reportType)} className={actionButtonClass}>
            Download PDF
          </button>
        </>
      )}
      {includePrint && (
        <button onClick={() => generatePDF(agencyCode, 'print-preview', reportType)} title="Preview before printing" className={actionButtonClass}>
          <span className="inline-flex w-5 shrink-0 justify-center" aria-hidden="true">🖨️</span>Print PDF
        </button>
      )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-3">
          <span>📥</span>
          Agency Data Downloads
        </h1>
        <p className="text-gray-500 mt-1">Download resource reports by LGU for Rizal Province</p>
      </div>

      {/* Filter Controls */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <div className="mb-4 flex flex-wrap items-center justify-start gap-3">
          <h2 className="text-lg font-semibold text-gray-800">Download Options</h2>
          <button
            type="button"
            onClick={handleClearSelectedAgency}
            disabled={selectedAgencyCode === defaultAgencyCode}
            className="rounded border border-black bg-white px-3 py-2 text-sm text-black hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear selected Agency/LGU
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Select Agency/LGU</label>
            <select
              value={selectedAgencyCode}
              onChange={(e) => void handleAgencyChange(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {(isAdmin || isViewer) && <option value="all">All Agencies (Provincial Summary)</option>}
              {[
                { label: 'Provincial', type: 'provincial' },
                { label: 'City', type: 'city' },
                { label: 'Municipalities', type: 'municipality' },
                { label: 'Response Cluster', type: 'agency' },
              ].map(group => (
                <optgroup key={group.type} label={group.label}>
                  {RIZAL_LGUS.filter(lgu => lgu.type === group.type).map(lgu => (
                    <option key={lgu.code} value={lgu.code}>{lgu.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        {selectionError && <p className="mt-4 text-sm text-red-700" role="alert">{selectionError}</p>}
        {exportError && <p className="mt-4 text-sm text-red-700" role="alert">{exportError}</p>}
        {isLoadingAgency && <p className="mt-4 text-sm text-blue-700" role="status">Loading {getMunicipalityName(selectedAgencyCode)} data...</p>}

      </div>

      {/* Quick Download Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="min-w-0 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-blue-100">Equipment Report</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">
                {equipment.reduce((sum, item) => sum + item.quantity, 0)}
              </p>
              <p className="mt-1 break-words text-[11px] leading-tight text-blue-200">Total Units</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">🔧</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'equipment', true, true, true)}</div>
        </div>

        <div className="min-w-0 rounded-xl bg-gradient-to-br from-green-500 to-green-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-green-100">Vehicle Report</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">{vehicles.reduce((sum, item) => sum + (item.quantity || 1), 0)}</p>
              <p className="mt-1 break-words text-[11px] leading-tight text-green-200">Total Units</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">🚗</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'vehicles', true, true, true)}</div>
        </div>

        <div className="min-w-0 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-orange-100">Personnel Report</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">{personnel.length}</p>
              <p className="mt-1 break-words text-[11px] leading-tight text-orange-200">Total Personnel</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">👥</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'personnel', true, true, true)}</div>
        </div>

        <div className="min-w-0 rounded-xl bg-gradient-to-br from-purple-500 to-purple-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-purple-100">ACDV Report</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">{acdvData.length}</p>
              <p className="mt-1 break-words text-[11px] leading-tight text-purple-200">Total Organizations</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">🤝</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'acdv', true, true, true)}</div>
        </div>

        <div className="min-w-0 rounded-xl bg-gradient-to-br from-teal-500 to-teal-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-teal-100">HADR Team</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">{hadrTeamMemberCount}</p>
              <p className="mt-1 break-words text-[11px] leading-tight text-teal-200">Team Members</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">🚨</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'hadr_team', true, true, true)}</div>
        </div>

        <div className="min-w-0 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 p-2 text-white">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-medium leading-tight text-indigo-100">All Resources</p>
              <p className="mt-1 break-all text-2xl font-bold leading-none tabular-nums">{totalResourceCount}</p>
              <p className="mt-1 break-words text-[11px] leading-tight text-indigo-200">Total Resources</p>
            </div>
            <div className="ml-1 shrink-0 text-2xl leading-none opacity-50">📦</div>
          </div>
          <div className="mt-2">{renderExportActions(selectedAgencyCode, 'all', true, true, true)}</div>
        </div>
      </div>

      {/* Agency Summary Cards */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h2 className="text-lg font-semibold text-gray-800 mb-4">Rizal Province LGU Summary</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">LGU / Agency</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700">Type</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-blue-700">🔧 Equipment</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-green-700">🚗 Vehicles</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-orange-700">👥 Personnel</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-purple-700">🤝 ACDV</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700">Total</th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {agencyStats.map((agency) => (
                <tr key={agency.code} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${agency.type === 'provincial' ? 'bg-purple-100' :
                        agency.type === 'city' ? 'bg-blue-100' : 'bg-green-100'
                        }`}>
                        {agency.type === 'provincial' ? '🏛️' : agency.type === 'city' ? '🏙️' : '🏘️'}
                      </span>
                      <span className="font-medium text-gray-800">{agency.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`px-2 py-1 rounded-full text-xs ${agency.type === 'provincial' ? 'bg-purple-100 text-purple-700' :
                      agency.type === 'city' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                      }`}>
                      {agency.type === 'agency' ? 'Response Cluster' : agency.type.charAt(0).toUpperCase() + agency.type.slice(1)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-semibold text-blue-600">{agency.equipmentCount}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-semibold text-green-600">{agency.vehicleCount}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-semibold text-orange-600">{agency.personnelCount}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-semibold text-purple-600">{agency.acdvCount}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-bold text-gray-800">{agency.totalResources}</span>
                  </td>
                  <td className="px-4 py-3">
                    {renderExportActions(agency.code, 'all', true)}
                  </td>

                </tr>
              ))}
              {/* Total Row */}
              <tr className="bg-gray-100 font-bold">
                <td className="px-4 py-3 text-gray-800">{selectedAgencyCode === 'all' ? 'PROVINCIAL TOTAL' : `${getMunicipalityName(selectedAgencyCode)} TOTAL`}</td>
                <td className="px-4 py-3 text-center">-</td>
                <td className="px-4 py-3 text-center text-blue-600">
                  {agencyStats.reduce((sum, a) => sum + a.equipmentCount, 0)}
                </td>
                <td className="px-4 py-3 text-center text-green-600">
                  {agencyStats.reduce((sum, a) => sum + a.vehicleCount, 0)}
                </td>
                <td className="px-4 py-3 text-center text-orange-600">
                  {agencyStats.reduce((sum, a) => sum + a.personnelCount, 0)}
                </td>
                <td className="px-4 py-3 text-center text-purple-600">
                  {agencyStats.reduce((sum, a) => sum + a.acdvCount, 0)}
                </td>
                <td className="px-4 py-3 text-center text-gray-800">
                  {agencyStats.reduce((sum, a) => sum + a.totalResources, 0)}
                </td>
                <td className="px-4 py-3">
                  {selectedAgencyCode === 'all' && renderExportActions('all', 'all', true)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
