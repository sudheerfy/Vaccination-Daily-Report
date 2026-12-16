/* ============================================================================
 * U-WIN Dynamic Daily Vaccination Report & Mobile Field Companion (<=420px)
 * Pure static HTML/CSS/JS compatible with GitHub Pages.
 * ============================================================================ */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ----------------------------------------------------------------------------
// Date Utilities (UTC-based to avoid timezone/DST off-by-one errors)
// ----------------------------------------------------------------------------
function parseDateValue(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return new Date(Date.UTC(val.getFullYear(), val.getMonth(), val.getDate()));
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date (days since 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86400000;
    const d = new Date(utcMs);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  const s = String(val).trim();
  if (!s || s === '-' || s.toLowerCase() === 'nan' || s.toLowerCase() === 'nat') return null;

  // DD-MM-YYYY or DD/MM/YYYY
  let m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  }
  // YYYY-MM-DD
  m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }
  // DD-MMM-YYYY (e.g. 25-Nov-2026)
  m = s.match(/^(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{4})$/);
  if (m) {
    const monIdx = MONTHS_SHORT.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
    if (monIdx >= 0) {
      return new Date(Date.UTC(Number(m[3]), monIdx, Number(m[1])));
    }
  }
  return null;
}

function formatDateDisplay(dt) {
  if (!dt) return '-';
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const m = MONTHS_SHORT[dt.getUTCMonth()];
  const y = dt.getUTCFullYear();
  return `${d}-${m}-${y}`;
}

function formatDateShort(dt) {
  if (!dt) return '-';
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const m = MONTHS_SHORT[dt.getUTCMonth()];
  return `${d}-${m}`;
}

function formatDobString(val, parsedDt) {
  if (typeof val === 'string' && val.trim() && !/^\d{5,}$/.test(val.trim())) {
    return val.trim();
  }
  if (parsedDt) {
    const d = String(parsedDt.getUTCDate()).padStart(2, '0');
    const m = String(parsedDt.getUTCMonth() + 1).padStart(2, '0');
    const y = parsedDt.getUTCFullYear();
    return `${d}-${m}-${y}`;
  }
  return '-';
}

function addDaysUTC(dt, days) {
  return new Date(dt.getTime() + days * 86400000);
}

// ----------------------------------------------------------------------------
// Inclusive Age Calculation (DOB = Day 1, Vaccination Date = Final Day)
// ----------------------------------------------------------------------------
function computeInclusiveAge(dobDt, sessionDt, bType = '') {
  if (!dobDt || !sessionDt) return '-';
  let inclusiveDays = Math.floor((sessionDt.getTime() - dobDt.getTime()) / 86400000) + 1;
  if (inclusiveDays <= 0) inclusiveDays = 1;

  if (String(bType).toLowerCase().includes('pregnant')) {
    let years = sessionDt.getUTCFullYear() - dobDt.getUTCFullYear();
    const mDiff = sessionDt.getUTCMonth() - dobDt.getUTCMonth();
    if (mDiff < 0 || (mDiff === 0 && sessionDt.getUTCDate() < dobDt.getUTCDate())) {
      years -= 1;
    }
    return `${years} Yrs`;
  }

  const months = Math.floor(inclusiveDays / 30);
  const days = inclusiveDays % 30;
  if (months === 0) return `${days}D`;
  return `${months}M ${days}D`;
}

// ----------------------------------------------------------------------------
// UIP Schedule & Catch-Up Engine
// ----------------------------------------------------------------------------
function getUipTargetDue(vaxStr) {
  const v = vaxStr.toLowerCase();
  if (['penta-1', 'opv-1', 'rvv-1', 'pcv-1', 'fipv-1'].some((x) => v.includes(x))) {
    return { days: 42, label: '6 Wks (42D)' };
  }
  if (['penta-2', 'opv-2', 'rvv-2'].some((x) => v.includes(x))) {
    return { days: 70, label: '10 Wks (70D)' };
  }
  if (['penta-3', 'opv-3', 'rvv-3', 'pcv-2', 'fipv-2'].some((x) => v.includes(x))) {
    return { days: 98, label: '14 Wks (98D)' };
  }
  if (['mr-1', 'vit a-1', 'fipv-3', 'pcv-booster', 'je-1'].some((x) => v.includes(x))) {
    return { days: 270, label: '9 Mos (270D)' };
  }
  if (['mr-2', 'dpt-booster-1', 'opv-booster', 'vit a-2', 'je-2'].some((x) => v.includes(x))) {
    return { days: 480, label: '16 Mos (480D)' };
  }
  if (['dpt-2', 'dpt-booster-2'].some((x) => v.includes(x))) {
    return { days: 1825, label: '5 Yrs (1825D)' };
  }
  if (['td-adolescent', 'td-10', 'td-16'].some((x) => v.includes(x))) {
    return { days: 3650, label: '10 Yrs (3650D)' };
  }
  return null;
}

function getCatchupAction(severity, worstVax, nextDate) {
  const v = worstVax.toLowerCase();
  if (severity === 'CRITICAL') {
    if (['penta-3', 'opv-3', 'pcv-2', 'fipv-2'].some((x) => v.includes(x))) {
      return `Dose-3 caught up; schedule MR-1/PCV-B at next due (${nextDate})`;
    }
    if (['penta-1', 'opv-1', 'rvv-1'].some((x) => v.includes(x))) {
      return `Late primary start; mobilize strictly for Dose-2 on ${nextDate}`;
    }
    if (v.includes('fipv-3') || v.includes('pcv-booster') || v.includes('mr-1')) {
      return '9M doses caught up; schedule 16M booster at due age';
    }
    if (v.includes('booster') || v.includes('mr-2')) {
      return 'Booster caught up; record in MCP card & update U-WIN portal';
    }
  } else if (severity === 'MODERATE') {
    if (['penta-1', 'opv-1', 'penta-2', 'opv-2'].some((x) => v.includes(x))) {
      return `Primary catch-up active; mobilize for next dose on ${nextDate}`;
    }
    if (['pcv-booster', 'fipv-3', 'mr-1'].some((x) => v.includes(x))) {
      return '9M doses administered; schedule 16M booster at due age';
    }
    if (v.includes('booster') || v.includes('mr-2')) {
      return 'Booster dose caught up; track Vitamin-A rounds';
    }
    if (['penta-3', 'opv-3'].some((x) => v.includes(x))) {
      return 'Infant series complete; schedule 9M MR-1 at due age';
    }
  } else if (severity === 'MILD') {
    if (['penta-1', 'opv-1', 'penta-2', 'opv-2'].some((x) => v.includes(x))) {
      return `Follow 4-week interval; next dose due on ${nextDate}`;
    }
    if (['penta-3', 'opv-3'].some((x) => v.includes(x))) {
      return 'Infant series complete; schedule 9M MR-1 at due age';
    }
    if (v.includes('dpt-2')) {
      return 'DPT booster caught up; schedule Td-10 at 10 Years Age';
    }
  }
  return 'Routine follow-up on schedule';
}

function getDelayedDisplay(worstVax, targetLabel) {
  const due = targetLabel.split('(')[0].trim();
  return `${worstVax} (${due})`;
}

// ----------------------------------------------------------------------------
// Dynamic Excel Row Parser
// ----------------------------------------------------------------------------
function parseUwinRows(rawRows, sourceName) {
  if (!Array.isArray(rawRows) || rawRows.length < 2) {
    throw new Error('Excel file appears empty or invalid.');
  }

  // Row 0 period string
  const periodLine = String((rawRows[0] && rawRows[0][0]) || '').trim();
  const periodDates = periodLine.match(/\d{2}-[A-Za-z]{3}-\d{4}/g) || [];
  const periodText = periodDates.length >= 2
    ? `${periodDates[0]} to ${periodDates[1]}`
    : (periodLine.replace(/^Vaccinated Beneficiaries list period\s*-\s*/i, '') || 'Daily Session');

  // Rows 1 & 2 metadata
  const meta = {
    'State': 'Uttar Pradesh',
    'District': '-',
    'Sub-district': '-',
    'Name of Health Facility': 'Health Facility',
    'Vaccinator Name & Number': '-'
  };

  for (let r = 1; r < Math.min(4, rawRows.length); r++) {
    const row = rawRows[r] || [];
    for (const cell of row) {
      if (cell === null || cell === undefined) continue;
      const s = String(cell).trim();
      const colonIdx = s.indexOf(':');
      if (colonIdx > 0) {
        const k = s.slice(0, colonIdx).trim();
        const v = s.slice(colonIdx + 1).trim();
        if (k && v) meta[k] = v;
      }
    }
  }

  // Detect U-WIN Vaccinated Beneficiaries list strictly from internal sheet content (filename independent)
  let headerIdx = -1;
  for (let r = 0; r < Math.min(12, rawRows.length); r++) {
    const vals = (rawRows[r] || []).map((x) => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase());
    const hasBenType = vals.some((x) => x === 'type of beneficiary');
    const hasName = vals.some((x) => x === 'name');
    const hasVaxDate = vals.some((x) => x.includes('date of vaccination'));
    const hasDob = vals.some((x) => x.includes('date of birth'));
    if (hasBenType && hasName && hasVaxDate && hasDob) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) {
    throw new Error('Invalid Excel content. Please upload a valid U-WIN Vaccinated Beneficiaries (.xlsx) sheet.');
  }

  const headers = (rawRows[headerIdx] || []).map((h) => String(h || '').replace(/\s+/g, ' ').trim());
  const dataRows = rawRows.slice(headerIdx + 1).filter((row) =>
    Array.isArray(row) && row.some((c) => c !== null && c !== undefined && String(c).trim() !== '')
  );

  if (dataRows.length === 0) {
    throw new Error('No vaccinated beneficiary records found in this Excel file.');
  }

  const findColIdx = (pred, fallback) => {
    const idx = headers.findIndex(pred);
    return idx >= 0 ? idx : fallback;
  };

  const colIdx = {
    name: findColIdx((c) => c.toLowerCase() === 'name', 1),
    type: findColIdx((c) => c.toLowerCase().includes('type of beneficiary'), 0),
    guardian: findColIdx((c) => /guardian|mother|father/i.test(c), 2),
    dob: findColIdx((c) => /birth|dob/i.test(c), 3),
    mob: findColIdx((c) => /mobile|phone/i.test(c), 4),
    idType: findColIdx((c) => c.toLowerCase().includes('id type'), 5),
    idNum: findColIdx((c) => c.toLowerCase().includes('id number'), 6),
    vac: findColIdx((c) => c.toLowerCase().includes('vaccinator') && !c.toLowerCase().includes('site'), 7),
    site: findColIdx((c) => c.toLowerCase().includes('site'), 8),
    vaxDate: findColIdx((c) => c.toLowerCase().includes('vaccination') && c.toLowerCase().includes('date'), 9)
  };

  const KNOWN_UWIN_ANTIGENS = new Set([
    'td', 'bcg', 'opv', 'hep-b', 'penta', 'rvv', 'pcv', 'fipv', 'mr', 'je',
    'dpt', 'mmr', 'typhoid', 'vit-a', 'td-adolescent', 'mr-campaign', 'je-campaign', 'hpv'
  ]);
  const standardIdxSet = new Set(Object.values(colIdx));
  const vaccineCols = [];
  headers.forEach((h, i) => {
    if (h && !standardIdxSet.has(i) && !h.toLowerCase().startsWith('unnamed')) {
      vaccineCols.push({ idx: i, name: h });
    }
  });
  const hasKnownAntigen = vaccineCols.some((c) => KNOWN_UWIN_ANTIGENS.has(c.name.toLowerCase()));
  if (vaccineCols.length === 0 || !hasKnownAntigen) {
    throw new Error('Invalid Excel content: U-WIN vaccine columns (OPV, Penta, MR, Td, etc.) not found.');
  }

  // Determine actual session dates from Date of Vaccination column
  const rowDates = dataRows
    .map((r) => parseDateValue(r[colIdx.vaxDate]))
    .filter(Boolean);

  let primarySessionDt = rowDates[0] || parseDateValue(periodDates[periodDates.length - 1]) || new Date();
  const uniqueDateStrs = [...new Set(rowDates.map((d) => formatDateDisplay(d)))];
  const sessionDateLabel = uniqueDateStrs.length > 1
    ? `${uniqueDateStrs[0]} (${uniqueDateStrs.length} dates)`
    : formatDateDisplay(primarySessionDt);

  const next28GlobalDt = addDaysUTC(primarySessionDt, 28);
  const next28GlobalStr = formatDateDisplay(next28GlobalDt);

  const sessionSite = dataRows.length > 0 && dataRows[0][colIdx.site]
    ? String(dataRows[0][colIdx.site]).trim()
    : 'Sub-Center';
  const siteVaccinator = dataRows.length > 0 && dataRows[0][colIdx.vac]
    ? String(dataRows[0][colIdx.vac]).trim()
    : 'ANM';

  // Aggregate vaccine stats, categories, photo IDs
  const vaccineStats = {};
  let totalDoses = 0;
  const typeCounts = {};
  const idCounts = {};
  const phoneMap = {};
  const beneficiaries = [];
  const immediateFollowups = [];
  const delayedChildren = [];
  let mobilePresentCount = 0;

  let delayStats = {
    totalChildren: 0,
    critical: 0,
    moderate: 0,
    mild: 0,
    ontime: 0
  };

  dataRows.forEach((row, i) => {
    const sno = i + 1;
    const rawName = row[colIdx.name];
    const name = rawName ? String(rawName).trim() : `Beneficiary ${sno}`;
    const rawGuardian = row[colIdx.guardian];
    const guardian = rawGuardian && String(rawGuardian).trim() ? String(rawGuardian).trim() : '-';
    const bType = row[colIdx.type] ? String(row[colIdx.type]).trim() : 'Infant';
    const dobDt = parseDateValue(row[colIdx.dob]);
    const dobStr = formatDobString(row[colIdx.dob], dobDt);
    const rowSessionDt = parseDateValue(row[colIdx.vaxDate]) || primarySessionDt;
    const rowNext28Dt = addDaysUTC(rowSessionDt, 28);
    const rowNext28Str = formatDateDisplay(rowNext28Dt);

    const ageStr = computeInclusiveAge(dobDt, rowSessionDt, bType);
    const mob = row[colIdx.mob] && String(row[colIdx.mob]).trim() ? String(row[colIdx.mob]).trim() : '-';
    const idType = row[colIdx.idType] && String(row[colIdx.idType]).trim() ? String(row[colIdx.idType]).trim() : '-';
    const idNum = row[colIdx.idNum] && String(row[colIdx.idNum]).trim() ? String(row[colIdx.idNum]).trim() : '-';

    typeCounts[bType] = (typeCounts[bType] || 0) + 1;
    idCounts[idType] = (idCounts[idType] || 0) + 1;
    if (mob !== '-' && mob.replace(/\D/g, '').length >= 8) {
      mobilePresentCount += 1;
      phoneMap[mob] = phoneMap[mob] || [];
      phoneMap[mob].push({ name, guardian, bType, dobStr });
    }

    const givenList = [];
    vaccineCols.forEach(({ idx, name: colName }) => {
      const val = row[idx];
      if (val !== null && val !== undefined && String(val).trim() !== '' && String(val).trim().toLowerCase() !== 'nan') {
        const cleanDose = String(val).trim();
        givenList.push(cleanDose);
        if (!vaccineStats[colName]) {
          vaccineStats[colName] = { total: 0, breakdown: {} };
        }
        vaccineStats[colName].total += 1;
        vaccineStats[colName].breakdown[cleanDose] = (vaccineStats[colName].breakdown[cleanDose] || 0) + 1;
        totalDoses += 1;
      }
    });

    const givenLower = givenList.map((x) => x.toLowerCase());
    let nextDose = '';
    let nextDate = '';
    let isImmediate = false;

    const bLower = bType.toLowerCase();
    if (bLower === 'infant') {
      if (givenLower.some((x) => x.includes('penta-1'))) {
        nextDose = 'OPV-2, Penta-2, RVV-2';
        nextDate = rowNext28Str;
        isImmediate = true;
      } else if (givenLower.some((x) => x.includes('penta-2'))) {
        nextDose = 'OPV-3, Penta-3, RVV-3, PCV-2, fIPV-2';
        nextDate = rowNext28Str;
        isImmediate = true;
      } else if (givenLower.some((x) => x.includes('penta-3'))) {
        nextDose = 'MR-1, PCV-Booster, fIPV-3, Vit-A-1';
        nextDate = 'At 9 Months Age';
      } else if (givenLower.some((x) => x.includes('mr-1') || x.includes('fipv-3'))) {
        nextDose = 'MR-2, DPT-B-1, OPV-B, Vit-A-2';
        nextDate = 'At 16-24 Months Age';
      }
    } else if (bLower === 'children') {
      if (givenLower.some((x) => x.includes('dpt-booster-1'))) {
        nextDose = 'DPT-Booster-2';
        nextDate = 'At 5-6 Years Age';
      } else if (givenLower.some((x) => x.includes('dpt-2'))) {
        nextDose = 'Td 10';
        nextDate = 'At 10 Years Age';
      }
    } else if (bLower.includes('pregnant')) {
      if (givenLower.some((x) => x.includes('td-1'))) {
        nextDose = 'Td-2';
        nextDate = rowNext28Str;
        isImmediate = true;
      } else if (givenLower.some((x) => x.includes('td-2') || x.includes('booster'))) {
        nextDose = 'Birth Doses (BCG, OPV-0, HepB-0)';
        nextDate = 'Post-Delivery';
      }
    }

    const record = {
      sno,
      name,
      guardian,
      type: bType,
      dob: dobStr,
      age: ageStr,
      mob,
      idType,
      idNum,
      givenList,
      givenSummary: givenList.join(', '),
      nextDose,
      nextDate,
      isImmediate,
      sessionDate: formatDateDisplay(rowSessionDt)
    };

    beneficiaries.push(record);
    if (isImmediate) immediateFollowups.push(record);

    // Delayed Vaccination Analysis (Infants & Children)
    if (!bLower.includes('pregnant') && dobDt) {
      delayStats.totalChildren += 1;
      const inclusiveDays = Math.floor((rowSessionDt.getTime() - dobDt.getTime()) / 86400000) + 1;
      const delays = [];
      givenList.forEach((vax) => {
        const target = getUipTargetDue(vax);
        if (target) {
          delays.push({
            delayDays: inclusiveDays - target.days,
            targetDays: target.days,
            targetLabel: target.label,
            vax
          });
        }
      });

      if (delays.length > 0) {
        delays.sort((a, b) => b.delayDays - a.delayDays);
        const worst = delays[0];
        let status = 'ON-TIME';
        let desc = worst.delayDays >= 0 ? `+${worst.delayDays}D (Normal)` : `${worst.delayDays}D (Early)`;

        if (worst.delayDays > 60) {
          status = 'CRITICAL';
          desc = `+${worst.delayDays}D (~${Math.floor(worst.delayDays / 30)}M Late)`;
          delayStats.critical += 1;
        } else if (worst.delayDays > 20) {
          status = 'MODERATE';
          desc = `+${worst.delayDays}D (~${Math.floor(worst.delayDays / 7)}W Late)`;
          delayStats.moderate += 1;
        } else if (worst.delayDays > 14) {
          status = 'MILD';
          desc = `+${worst.delayDays}D (~${Math.floor(worst.delayDays / 7)}W Late)`;
          delayStats.mild += 1;
        } else {
          delayStats.ontime += 1;
        }

        delayedChildren.push({
          name,
          guardian,
          type: bType,
          dob: dobStr,
          age: ageStr,
          mob,
          idType,
          idNum,
          givenList,
          givenSummary: givenList.join(', '),
          delayedDisplay: getDelayedDisplay(worst.vax, worst.targetLabel),
          delayDays: worst.delayDays,
          delayStatus: status,
          delayDesc: desc,
          action: getCatchupAction(status, worst.vax, rowNext28Str),
          nextDate: isImmediate ? rowNext28Str : nextDate
        });
      }
    }
  });

  delayedChildren.sort((a, b) => b.delayDays - a.delayDays);

  // Shared phone cohorts (families with >1 beneficiary on same mobile)
  const sharedCohorts = Object.entries(phoneMap)
    .filter(([, list]) => list.length > 1)
    .map(([mob, list]) => ({ mob, members: list }));

  return {
    sourceName,
    periodText,
    sessionDateLabel,
    next28GlobalStr,
    next28ShortStr: formatDateShort(next28GlobalDt),
    meta,
    sessionSite,
    siteVaccinator,
    totalBeneficiaries: beneficiaries.length,
    totalDoses,
    typeCounts,
    idCounts,
    mobileVerifiedPct: beneficiaries.length ? Math.round((mobilePresentCount / beneficiaries.length) * 100) : 0,
    vaccineStats,
    beneficiaries,
    immediateFollowups,
    delayedChildren,
    delayStats,
    sharedCohorts
  };
}

// ----------------------------------------------------------------------------
// App State & Rendering
// ----------------------------------------------------------------------------
let appData = null;
let currentFilter = 'all';
let currentSearch = '';
let currentAshaFilter = 'immediate';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showBanner(msg, isError = false, showActions = false) {
  const banner = document.getElementById('statusBanner');
  const txt = document.getElementById('statusBannerText');
  const uploadNewBtn = document.getElementById('uploadNewBannerBtn');
  const clearBtn = document.getElementById('clearReportBtn');
  txt.textContent = msg;
  banner.classList.toggle('error', isError);
  banner.classList.remove('hidden');
  uploadNewBtn.classList.toggle('hidden', !showActions);
  clearBtn.classList.toggle('hidden', !showActions);
}

function hideBanner() {
  document.getElementById('statusBanner').classList.add('hidden');
}

function setReportVisible(hasReport) {
  document.getElementById('uploadGate').classList.toggle('hidden', hasReport);
  document.getElementById('reportWorkspace').classList.toggle('hidden', !hasReport);
  document.getElementById('bottomNav').classList.toggle('hidden', !hasReport);
  if (!hasReport) {
    document.getElementById('hdrFacility').textContent = 'Upload U-WIN Excel (.xlsx) to analyze';
  }
}

function categoryBadgeClass(type) {
  const t = type.toLowerCase();
  if (t.includes('pregnant')) return 'cat-pw';
  if (t.includes('child')) return 'cat-children';
  return 'cat-infant';
}

function renderAll() {
  const d = appData;
  if (!d) return;
  const facility = d.meta['Name of Health Facility'] || 'CHC';

  setReportVisible(true);

  // Header
  document.getElementById('hdrFacility').textContent = `${facility} • ${d.sessionSite} • Session: ${d.sessionDateLabel}`;

  // Nav Badges
  document.getElementById('navBadgeMaster').textContent = d.totalBeneficiaries;
  document.getElementById('navBadgeAsha').textContent = d.immediateFollowups.length;
  const delayedCount = d.delayStats.critical + d.delayStats.moderate + d.delayStats.mild;
  document.getElementById('navBadgeDelayed').textContent = delayedCount;

  renderDashboardTab();
  renderBeneficiariesTab();
  renderAshaTab();
  renderDelayedTab();
  syncHeaderHeight();
}

function renderDashboardTab() {
  const d = appData;
  const m = d.meta;

  // 1. Session Info Grid
  const infoItems = [
    { lbl: 'State / District', val: `${m['State'] || '-'} / ${m['District'] || '-'}` },
    { lbl: 'Block / Facility', val: `${m['Sub-district'] || '-'} / ${m['Name of Health Facility'] || '-'}` },
    { lbl: 'Session Site', val: d.sessionSite },
    { lbl: 'Vaccinator (U-WIN)', val: m['Vaccinator Name & Number'] || d.siteVaccinator },
    { lbl: 'Vaccination Date', val: d.sessionDateLabel },
    { lbl: 'Next 28-Day Session', val: d.next28GlobalStr, highlight: true },
    { lbl: 'Export Period', val: d.periodText, full: true }
  ];

  document.getElementById('sessionInfoGrid').innerHTML = infoItems.map((it) => `
    <div class="info-cell ${it.full ? 'full' : ''}">
      <span class="info-label">${escapeHtml(it.lbl)}</span>
      <span class="info-value ${it.highlight ? 'highlight' : ''}">${escapeHtml(it.val)}</span>
    </div>
  `).join('');

  // 2. KPI Grid
  const infants = d.typeCounts['Infant'] || 0;
  const children = d.typeCounts['Children'] || 0;
  const pw = d.typeCounts['Pregnant Woman'] || 0;
  const urgent = d.immediateFollowups.length;

  const kpis = [
    { lbl: 'Beneficiaries', val: d.totalBeneficiaries, sub: '100% Verified', bg: 'var(--blue-bg)', fg: 'var(--blue-fg)', stripe: 'var(--blue-bar)' },
    { lbl: 'Total Doses', val: d.totalDoses, sub: `${(d.totalDoses / Math.max(1, d.totalBeneficiaries)).toFixed(2)} / ben`, bg: 'var(--green-bg)', fg: 'var(--green-fg)', stripe: 'var(--green-bar)' },
    { lbl: 'Infants (0-1Y)', val: infants, sub: `${Math.round((infants / Math.max(1, d.totalBeneficiaries)) * 100)}%`, bg: 'var(--amber-bg)', fg: 'var(--amber-fg)', stripe: 'var(--amber-bar)' },
    { lbl: 'Children (1-5Y)', val: children, sub: `${Math.round((children / Math.max(1, d.totalBeneficiaries)) * 100)}%`, bg: 'var(--purple-bg)', fg: 'var(--purple-fg)', stripe: 'var(--purple-bar)' },
    { lbl: 'Pregnant', val: pw, sub: `${Math.round((pw / Math.max(1, d.totalBeneficiaries)) * 100)}%`, bg: 'var(--rose-bg)', fg: 'var(--rose-fg)', stripe: 'var(--rose-bar)' },
    { lbl: '4-Wk Target', val: urgent, sub: d.next28ShortStr, bg: 'var(--red-bg)', fg: 'var(--red-fg)', stripe: 'var(--red-bar)' }
  ];

  document.getElementById('kpiGrid').innerHTML = kpis.map((k) => `
    <div class="kpi-card" style="background:${k.bg}; color:${k.fg}; --stripe:${k.stripe};">
      <span class="kpi-label">${escapeHtml(k.lbl)}</span>
      <span class="kpi-val">${escapeHtml(k.val)}</span>
      <span class="kpi-sub">${escapeHtml(k.sub)}</span>
    </div>
  `).join('');

  // 3. Dynamic Field Directives & Alerts
  const alerts = [];
  const immNames = d.immediateFollowups.map((b) => `${b.name} (${b.nextDose.split(',')[0]})`).join(', ');
  alerts.push({
    tone: 'red',
    title: `28-DAY DUE TARGET (${d.next28GlobalStr})`,
    body: urgent > 0
      ? `${urgent} beneficiaries require follow-up 28 days later on ${d.next28GlobalStr}: ${immNames}. Use the ASHA Call tab for mobilization.`
      : 'No beneficiaries require an immediate 28-day follow-up from this session.'
  });

  const delayedFocus = d.delayedChildren.filter((c) => c.delayStatus === 'CRITICAL' || c.delayStatus === 'MODERATE');
  if (delayedFocus.length > 0) {
    const summary = delayedFocus
      .slice(0, 3)
      .map((c) => `${c.name} (${c.age}, ${c.delayDesc})`)
      .join('; ');
    alerts.push({
      tone: 'amber',
      title: `CATCH-UP MOBILIZATION (${delayedFocus.length} DELAYED)`,
      body: `Priority catch-up recorded for: ${summary}. Track next scheduled boosters strictly in MCP cards.`
    });
  }

  if (d.sharedCohorts.length > 0) {
    const cohortText = d.sharedCohorts
      .map((c) => `${c.mob} (${c.members.map((m) => m.name).join(', ')})`)
      .join(' | ');
    alerts.push({
      tone: 'blue',
      title: 'FAMILY / SHARED MOBILE COHORTS',
      body: `Shared contact numbers detected: ${cohortText}. Coordinate single household ASHA call.`
    });
  }

  const idSummary = Object.entries(d.idCounts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
  alerts.push({
    tone: 'green',
    title: 'ID VERIFICATION & PORTAL COMPLIANCE',
    body: `Photo ID breakdown — ${idSummary}. Mobile connectivity: ${d.mobileVerifiedPct}% linked.`
  });

  document.getElementById('alertsStack').innerHTML = alerts.map((a) => `
    <div class="alert-card ${a.tone}">
      <div class="alert-title">${escapeHtml(a.title)}</div>
      <div class="alert-body">${escapeHtml(a.body)}</div>
    </div>
  `).join('');

  // 4. Antigen Consumption
  const antigens = Object.entries(d.vaccineStats);
  document.getElementById('antigenCountLabel').textContent = `${antigens.length} Antigens • ${d.totalDoses} Doses`;
  document.getElementById('antigenBreakdownList').innerHTML = antigens.map(([vac, info]) => {
    const detail = Object.entries(info.breakdown).map(([k, v]) => `${k}: ${v}`).join(', ');
    return `
      <div class="antigen-row">
        <div class="antigen-left">
          <div class="antigen-name">${escapeHtml(vac)}</div>
          <div class="antigen-detail">${escapeHtml(detail)}</div>
        </div>
        <div class="antigen-count">${info.total}</div>
      </div>
    `;
  }).join('');

  // 5. Integrity & Demographics
  const total = Math.max(1, d.totalBeneficiaries);
  const pInf = ((infants / total) * 100).toFixed(1);
  const pChi = ((children / total) * 100).toFixed(1);
  const pPw = ((pw / total) * 100).toFixed(1);

  document.getElementById('integrityCard').innerHTML = `
    <div><strong>Distribution:</strong> Infants ${pInf}% (${infants}) • Children ${pChi}% (${children}) • Pregnant ${pPw}% (${pw})</div>
    <div class="demo-bar">
      <div class="demo-seg-infant" style="width:${pInf}%"></div>
      <div class="demo-seg-child" style="width:${pChi}%"></div>
      <div class="demo-seg-pw" style="width:${pPw}%"></div>
    </div>
    <div><strong>Photo IDs:</strong> ${escapeHtml(idSummary)} • <strong>Mobile Linked:</strong> ${d.mobileVerifiedPct}%</div>
  `;
}

function renderCopyMobileHtml(mob) {
  const cleanPhone = String(mob || '').replace(/\D/g, '');
  if (cleanPhone.length < 8) return '<span>-</span>';
  return `<button type="button" class="copy-phone-btn" data-phone="${escapeHtml(cleanPhone)}" title="Tap to copy mobile number">${escapeHtml(mob)}</button>`;
}

function renderMetaRowHtml(item) {
  return `
      <div class="ben-meta-row">
        <span>Mobile: ${renderCopyMobileHtml(item.mob)}</span>
        <span>ID: ${escapeHtml(item.idType)} (${escapeHtml(item.idNum)})</span>
      </div>`;
}

function renderBeneficiariesTab() {
  const d = appData;
  const q = currentSearch.trim().toLowerCase();

  const filtered = d.beneficiaries.filter((b) => {
    if (currentFilter === 'immediate' && !b.isImmediate) return false;
    if (currentFilter !== 'all' && currentFilter !== 'immediate' && b.type !== currentFilter) return false;
    if (!q) return true;
    const hay = `${b.name} ${b.guardian} ${b.mob} ${b.givenSummary} ${b.nextDose} ${b.idNum}`.toLowerCase();
    return hay.includes(q);
  });

  document.getElementById('beneficiaryListSummary').textContent =
    `Showing ${filtered.length} of ${d.totalBeneficiaries} beneficiaries • ${d.immediateFollowups.length} immediate 28-day due`;

  const container = document.getElementById('beneficiaryCards');
  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state">No beneficiaries match your search or filter.</div>`;
    return;
  }

  container.innerHTML = filtered.map((b) => `
    <article class="ben-card ${b.isImmediate ? 'urgent' : ''}">
      <div class="ben-card-top">
        <div class="ben-name-row">
          <span class="sno-pill">#${b.sno}</span>
          <span class="ben-name">${escapeHtml(b.name)}</span>
          <span class="ben-dob">(DOB: ${escapeHtml(b.dob)})</span>
        </div>
        <span class="cat-badge ${categoryBadgeClass(b.type)}">${escapeHtml(b.type)}</span>
      </div>
      <div class="ben-subline">
        Guardian: <strong>${escapeHtml(b.guardian)}</strong> • Age: <strong>${escapeHtml(b.age)}</strong>
      </div>
      ${renderMetaRowHtml(b)}
      <div class="vax-block">
        <span class="block-label">Vaccines Given (${escapeHtml(b.sessionDate)})</span>
        <div class="vax-pills">
          ${b.givenList.map((v) => `<span class="vax-pill">${escapeHtml(v)}</span>`).join('')}
        </div>
      </div>
      <div class="due-box ${b.isImmediate ? 'immediate' : ''}">
        <strong>Next Due (${escapeHtml(b.nextDate || '-')}):</strong> ${escapeHtml(b.nextDose || 'On schedule')}
      </div>
    </article>
  `).join('');
}

function renderAshaTab() {
  const d = appData;
  const list = currentAshaFilter === 'immediate' ? d.immediateFollowups : d.beneficiaries;

  document.getElementById('ashaTargetDateBadge').textContent = `Target: ${d.next28GlobalStr}`;

  const container = document.getElementById('ashaCards');
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-state">No beneficiaries in this calling queue.</div>`;
    return;
  }

  container.innerHTML = list.map((b) => {
    const waMsg = encodeURIComponent(
      b.nextDose
        ? `Namaste! ${b.name} (${b.type}) ka agla U-WIN tika (${b.nextDose}) ${b.nextDate || '-'} ko ${d.sessionSite} par due hai. Kripya samay par session par aayein.`
        : `Namaste! ${b.name} (${b.type}) ka U-WIN tikakaran (${b.givenSummary || 'routine'}) ${d.sessionSite} par darj ho gaya hai.`
    );
    const cleanPhone = b.mob.replace(/\D/g, '');
    const hasPhone = cleanPhone.length >= 8;
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    return `
      <article class="ben-card ${b.isImmediate ? 'urgent' : ''}">
        <div class="ben-card-top">
          <div class="ben-name-row">
            <span class="sno-pill">#${b.sno}</span>
            <span class="ben-name">${escapeHtml(b.name)}</span>
            <span class="ben-dob">(DOB: ${escapeHtml(b.dob)})</span>
          </div>
          <span class="cat-badge ${categoryBadgeClass(b.type)}">${escapeHtml(b.type)}</span>
        </div>
        <div class="ben-subline">
          Guardian: <strong>${escapeHtml(b.guardian)}</strong> • Age: <strong>${escapeHtml(b.age)}</strong>
        </div>
        ${renderMetaRowHtml(b)}
        <div class="due-box ${b.isImmediate ? 'immediate' : ''}">
          <strong>Due ${escapeHtml(b.nextDate || '-')}:</strong> ${escapeHtml(b.nextDose || 'On schedule')}
        </div>
        <div class="asha-actions-row">
          ${hasPhone
            ? `<a class="action-call-btn" href="tel:${escapeHtml(cleanPhone)}">Call ${escapeHtml(b.mob)}</a>
               <a class="action-wa-btn" href="https://wa.me/${escapeHtml(waPhone)}?text=${waMsg}" target="_blank" rel="noopener">WhatsApp Alert</a>`
            : `<span class="action-btn-disabled">No Mobile</span>
               <span class="action-btn-disabled">WhatsApp N/A</span>`
          }
        </div>
      </article>
    `;
  }).join('');
}

function renderDelayedTab() {
  const d = appData;
  const ds = d.delayStats;

  const kpis = [
    { lbl: 'Children Evaluated', val: ds.totalChildren, bg: 'var(--blue-bg)', fg: 'var(--blue-fg)', stripe: 'var(--blue-bar)' },
    { lbl: 'Critical (>60D)', val: ds.critical, bg: 'var(--red-bg)', fg: 'var(--red-fg)', stripe: 'var(--red-bar)' },
    { lbl: 'Moderate (21-60D)', val: ds.moderate, bg: 'var(--amber-bg)', fg: 'var(--amber-fg)', stripe: 'var(--amber-bar)' },
    { lbl: 'Mild / On-Time', val: `${ds.mild + ds.ontime} (${ds.ontime} On-Time)`, bg: 'var(--green-bg)', fg: 'var(--green-fg)', stripe: 'var(--green-bar)' }
  ];

  document.getElementById('delayKpiGrid').innerHTML = kpis.map((k) => `
    <div class="kpi-card" style="background:${k.bg}; color:${k.fg}; --stripe:${k.stripe};">
      <span class="kpi-label">${escapeHtml(k.lbl)}</span>
      <span class="kpi-val" style="font-size:16px;">${escapeHtml(k.val)}</span>
    </div>
  `).join('');

  const container = document.getElementById('delayedCards');
  if (d.delayedChildren.length === 0) {
    container.innerHTML = `<div class="empty-state">No infant or child records available for delay evaluation.</div>`;
    return;
  }

  container.innerHTML = d.delayedChildren.map((c, idx) => `
    <article class="ben-card">
      <div class="ben-card-top">
        <div class="ben-name-row">
          <span class="sno-pill">#${idx + 1}</span>
          <span class="ben-name">${escapeHtml(c.name)}</span>
          <span class="ben-dob">(DOB: ${escapeHtml(c.dob)})</span>
        </div>
        <span class="delay-badge delay-${escapeHtml(c.delayStatus)}">${escapeHtml(c.delayStatus)}</span>
      </div>
      <div class="ben-subline">
        Guardian: <strong>${escapeHtml(c.guardian)}</strong> • Age: <strong>${escapeHtml(c.age)}</strong>
      </div>
      ${renderMetaRowHtml(c)}
      <div class="delay-detail-box">
        <div><strong>Evaluated Dose:</strong> ${escapeHtml(c.delayedDisplay)} • <strong>Extent:</strong> ${escapeHtml(c.delayDesc)}</div>
        <div style="margin-top:4px;"><strong>Action:</strong> ${escapeHtml(c.action)}</div>
      </div>
      <div class="vax-block">
        <span class="block-label">Vaccines Given</span>
        <div class="vax-pills">
          ${c.givenList.map((v) => `<span class="vax-pill">${escapeHtml(v)}</span>`).join('')}
        </div>
      </div>
    </article>
  `).join('');
}

// ----------------------------------------------------------------------------
// Landscape A4 PDF Export (Matches generate_pdf_report.py 3-Page Layout)
// ----------------------------------------------------------------------------
function safePdfText(val) {
  return String(val ?? '')
    .replace(/\u2022/g, '|')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function exportPdfReport() {
  if (!appData) return;
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showBanner('PDF library is still loading or offline. Please check internet connection.', true, true);
    return;
  }

  const d = appData;
  const m = d.meta;
  const facility = safePdfText(m['Name of Health Facility'] || 'Health Facility');
  const site = safePdfText(d.sessionSite);
  const sessionDate = safePdfText(d.sessionDateLabel);
  const vaccinatorMeta = safePdfText(m['Vaccinator Name & Number'] || d.siteVaccinator);

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }); // 297 x 210 mm

  const drawTextCell = (x, y, w, h, text, opts = {}) => {
    const {
      align = 'left',
      fontStyle = 'normal',
      fontSize = 7,
      textColor = [15, 23, 42],
      fillColor = null,
      drawColor = [226, 232, 240],
      border = true,
      padX = 1.5
    } = opts;

    if (fillColor && border) {
      doc.setFillColor(...fillColor);
      doc.setDrawColor(...drawColor);
      doc.rect(x, y, w, h, 'FD');
    } else if (fillColor) {
      doc.setFillColor(...fillColor);
      doc.rect(x, y, w, h, 'F');
    } else if (border) {
      doc.setDrawColor(...drawColor);
      doc.rect(x, y, w, h, 'S');
    }

    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(...textColor);
    const lineH = fontSize * 0.3528;
    const textY = y + (h - lineH) / 2;
    const str = safePdfText(text);
    if (align === 'center') {
      doc.text(str, x + w / 2, textY, { align: 'center', baseline: 'top' });
    } else if (align === 'right') {
      doc.text(str, x + w - padX, textY, { align: 'right', baseline: 'top' });
    } else {
      doc.text(str, x + padX, textY, { align: 'left', baseline: 'top' });
    }
  };

  const drawWrappedTableRow = (xStart, yStart, colWidths, colTexts, aligns, wrapCols, opts = {}) => {
    const {
      fontSize = 6.3,
      lineH = 3.3,
      minH = 5.2,
      fillColor = [255, 255, 255],
      drawColor = [203, 213, 225],
      fontStyles = [],
      textColors = []
    } = opts;

    doc.setFontSize(fontSize);
    const cellLines = colWidths.map((w, i) => {
      const txt = safePdfText(colTexts[i]);
      const style = fontStyles[i] || 'normal';
      doc.setFont('helvetica', style);
      if (wrapCols.includes(i)) {
        const lines = doc.splitTextToSize(txt || '-', Math.max(4, w - 2.4));
        return lines.length ? lines : ['-'];
      }
      // Single-line safe truncation so adjacent columns never overlap
      let clipped = txt || '-';
      const maxW = Math.max(3, w - 2.0);
      while (clipped.length > 2 && doc.getTextWidth(clipped) > maxW) {
        clipped = clipped.slice(0, -4) + '...';
      }
      return [clipped];
    });

    const maxLines = Math.max(...cellLines.map((l) => l.length), 1);
    const rowH = Math.max(maxLines * lineH + 1.6, minH);

    let cx = xStart;
    colWidths.forEach((w, i) => {
      doc.setFillColor(...fillColor);
      doc.setDrawColor(...drawColor);
      doc.rect(cx, yStart, w, rowH, 'FD');

      const style = fontStyles[i] || 'normal';
      const color = textColors[i] || [30, 41, 59];
      doc.setFont('helvetica', style);
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);

      const lines = cellLines[i];
      const totalTxtH = lines.length * lineH;
      let ty = yStart + (rowH - totalTxtH) / 2 + 0.3;
      const align = aligns[i] || 'left';

      lines.forEach((ln) => {
        if (align === 'center') {
          doc.text(ln, cx + w / 2, ty, { align: 'center', baseline: 'top' });
        } else if (align === 'right') {
          doc.text(ln, cx + w - 1.2, ty, { align: 'right', baseline: 'top' });
        } else {
          doc.text(ln, cx + 1.2, ty, { align: 'left', baseline: 'top' });
        }
        ty += lineH;
      });
      cx += w;
    });

    return rowH;
  };

  const drawRunningHeader = (pageNum) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(0, 0, 297, 11, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.line(0, 11, 297, 11);

    doc.setFillColor(11, 28, 57);
    doc.rect(10, 2.5, 3.5, 6, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(11, 28, 57);
    doc.text(`U-WIN IMMUNIZATION REPORT | ${facility} - ${site} | Session Date: ${sessionDate}`, 15, 4.2, { baseline: 'top' });

    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Page ${pageNum}`, 287, 4.3, { align: 'right', baseline: 'top' });
  };

  // ===========================================================================
  // PAGE 1: EXECUTIVE DASHBOARD
  // ===========================================================================
  // Top Navy Header Banner
  doc.setFillColor(11, 28, 57);
  doc.rect(0, 0, 297, 24.5, 'F');
  doc.setFillColor(220, 120, 20);
  doc.rect(0, 24.5, 297, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(240, 180, 80);
  doc.text('UNIVERSAL IMMUNIZATION PROGRAMME (U-WIN) | NATIONAL HEALTH MISSION', 10, 3.5, { baseline: 'top' });

  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('BENEFICIARY MASTER REGISTER & IMMUNIZATION MONITORING REPORT', 10, 7.6, { baseline: 'top' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(200, 215, 235);
  doc.text('Department of Health & Family Welfare | Government of Uttar Pradesh', 10, 13.8, { baseline: 'top' });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.text(`Health Facility: ${facility} | Session Site: ${site} | Mission Zero Dropout`, 10, 18.7, { baseline: 'top' });

  // Right Pill Badges
  doc.setFillColor(20, 45, 80);
  doc.setDrawColor(50, 85, 140);
  doc.rect(198, 3.5, 89, 9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(240, 180, 80);
  doc.text('SESSION DATE & STATUS', 242.5, 4.6, { align: 'center', baseline: 'top' });
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`${sessionDate} | SESSION COMPLETED`, 242.5, 8.1, { align: 'center', baseline: 'top' });

  doc.setFillColor(20, 45, 80);
  doc.rect(198, 14, 89, 9, 'FD');
  doc.setFontSize(6.5);
  doc.setTextColor(180, 210, 245);
  doc.text('VACCINATOR / U-WIN USER', 242.5, 15.0, { align: 'center', baseline: 'top' });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(vaccinatorMeta.slice(0, 38), 242.5, 18.5, { align: 'center', baseline: 'top' });

  // Section 1: 3-Column Administrative Grid
  let y = 28.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 28, 57);
  doc.text('1. SESSION & HEALTH FACILITY ADMINISTRATIVE DETAILS', 10, y + 0.8, { baseline: 'top' });
  y += 5;

  const metaRows = [
    [
      ['State', m['State'] || 'Uttar Pradesh'],
      ['District', m['District'] || '-'],
      ['Sub-District / Block', m['Sub-district'] || '-']
    ],
    [
      ['Health Facility', facility],
      ['Session Site Name', site],
      ['Date of Session', sessionDate]
    ],
    [
      ['Site Vaccinator (ANM)', vaccinatorMeta],
      ['U-WIN Portal User', 'Sudheer Singh'],
      ['Next Due Session (28-Day)', d.next28GlobalStr]
    ]
  ];

  metaRows.forEach((row) => {
    let cx = 10;
    row.forEach(([lbl, val]) => {
      drawTextCell(cx, y, 32, 4.6, `${lbl}:`, {
        fontStyle: 'bold',
        fontSize: 6.7,
        textColor: [100, 116, 139],
        fillColor: [248, 250, 252],
        padX: 1.4
      });
      const isStrong = lbl.includes('Next Due') || lbl.includes('Portal');
      drawTextCell(cx + 32, y, 60.33, 4.6, safePdfText(val).slice(0, 32), {
        fontStyle: isStrong ? 'bold' : 'normal',
        fontSize: 7.1,
        textColor: lbl.includes('Next Due') ? [185, 28, 28] : [15, 23, 42],
        fillColor: [248, 250, 252],
        padX: 1.4
      });
      cx += 92.33;
    });
    y += 4.6;
  });

  // Section 2: 6 Executive KPI Cards
  y += 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 28, 57);
  doc.text('2. EXECUTIVE SESSION SUMMARY & KEY PERFORMANCE METRICS', 10, y + 0.8, { baseline: 'top' });
  y += 5;

  const infants = d.typeCounts['Infant'] || 0;
  const children = d.typeCounts['Children'] || 0;
  const pw = d.typeCounts['Pregnant Woman'] || 0;
  const urgent = d.immediateFollowups.length;

  const kpis = [
    ['TOTAL BENEFICIARIES', String(d.totalBeneficiaries), [239, 246, 255], [30, 64, 175], [59, 130, 246]],
    ['TOTAL DOSES GIVEN', String(d.totalDoses), [240, 253, 244], [21, 128, 61], [34, 197, 94]],
    ['INFANTS (0-1 YR)', String(infants), [254, 252, 232], [161, 98, 7], [234, 179, 8]],
    ['CHILDREN (1-5 YR)', String(children), [250, 245, 255], [126, 34, 206], [168, 85, 247]],
    ['PREGNANT WOMEN', String(pw), [255, 241, 242], [190, 24, 93], [244, 63, 94]],
    ['4-WK IMMEDIATE TARGET', `${urgent} (${d.next28ShortStr})`, [254, 242, 242], [185, 28, 28], [239, 68, 68]]
  ];

  const kpiW = 44.5;
  const kpiH = 13.5;
  kpis.forEach(([title, val, bg, fg, stripe], i) => {
    const kx = 10 + i * (kpiW + 2.0);
    doc.setFillColor(...bg);
    doc.setDrawColor(226, 232, 240);
    doc.rect(kx, y, kpiW, kpiH, 'FD');
    doc.setFillColor(...stripe);
    doc.rect(kx, y, kpiW, 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(title, kx + kpiW / 2, y + 3.0, { align: 'center', baseline: 'top' });

    doc.setFontSize(10.5);
    doc.setTextColor(...fg);
    doc.text(val, kx + kpiW / 2, y + 7.2, { align: 'center', baseline: 'top' });
  });

  // Section 3 & 4: Two-Column Split
  const ySplit = y + kpiH + 3.5;
  const leftW = 146;
  const rightW = 127;
  const xLeft = 10;
  const xRight = xLeft + leftW + 4;

  // Left: Vaccine Consumption Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 28, 57);
  doc.text('3. VACCINE & ANTIGEN CONSUMPTION BREAKDOWN', xLeft, ySplit + 0.8, { baseline: 'top' });

  let vaxY = ySplit + 5;
  drawTextCell(xLeft, vaxY, 34, 4.6, 'Vaccine Antigen', { fontStyle: 'bold', fontSize: 6.8, textColor: [255, 255, 255], fillColor: [11, 28, 57], drawColor: [11, 28, 57] });
  drawTextCell(xLeft + 34, vaxY, 16, 4.6, 'Doses', { align: 'center', fontStyle: 'bold', fontSize: 6.8, textColor: [255, 255, 255], fillColor: [11, 28, 57], drawColor: [11, 28, 57] });
  drawTextCell(xLeft + 50, vaxY, 96, 4.6, 'Dose Level Consumption Details', { fontStyle: 'bold', fontSize: 6.8, textColor: [255, 255, 255], fillColor: [11, 28, 57], drawColor: [11, 28, 57] });
  vaxY += 4.6;

  const antigenEntries = Object.entries(d.vaccineStats);
  antigenEntries.forEach(([vac, info], idx) => {
    const bg = idx % 2 === 1 ? [248, 250, 252] : [255, 255, 255];
    const detailStr = Object.entries(info.breakdown).map(([k, v]) => `${k}: ${v}`).join(', ');
    drawTextCell(xLeft, vaxY, 34, 4.2, vac, { fontStyle: 'bold', fontSize: 6.8, textColor: [15, 23, 42], fillColor: bg });
    drawTextCell(xLeft + 34, vaxY, 16, 4.2, String(info.total), { align: 'center', fontStyle: 'normal', fontSize: 6.8, textColor: [15, 23, 42], fillColor: bg });
    drawTextCell(xLeft + 50, vaxY, 96, 4.2, detailStr.slice(0, 68), { fontStyle: 'normal', fontSize: 6.5, textColor: [51, 65, 85], fillColor: bg });
    vaxY += 4.2;
  });

  const avgDoses = (d.totalDoses / Math.max(1, d.totalBeneficiaries)).toFixed(2);
  drawTextCell(xLeft, vaxY, 34, 4.8, 'TOTAL DOSES', { fontStyle: 'bold', fontSize: 7, textColor: [30, 58, 138], fillColor: [224, 231, 255], drawColor: [199, 210, 254] });
  drawTextCell(xLeft + 34, vaxY, 16, 4.8, String(d.totalDoses), { align: 'center', fontStyle: 'bold', fontSize: 7, textColor: [30, 58, 138], fillColor: [224, 231, 255], drawColor: [199, 210, 254] });
  drawTextCell(xLeft + 50, vaxY, 96, 4.8, `${antigenEntries.length} Active Antigens | Avg ${avgDoses} doses/beneficiary`, { fontStyle: 'bold', fontSize: 6.9, textColor: [30, 58, 138], fillColor: [224, 231, 255], drawColor: [199, 210, 254] });
  const vaxBottomY = vaxY + 4.8;

  // Right: Operational Directives & Field Alerts (100% Dynamic)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 28, 57);
  doc.text('4. OPERATIONAL DIRECTIVES & FIELD ALERTS', xRight, ySplit + 0.8, { baseline: 'top' });

  const immListText = d.immediateFollowups.map((b) => `${b.name} (${b.nextDose.split(',')[0]})`).join(', ');
  const delayedFocus = d.delayedChildren.filter((c) => c.delayStatus === 'CRITICAL' || c.delayStatus === 'MODERATE');
  const delayFocusText = delayedFocus.length
    ? delayedFocus.slice(0, 3).map((c) => `${c.name} (${c.age}, ${c.delayDesc})`).join('; ')
    : 'All evaluated children are within mild or on-time UIP window.';
  const cohortText = d.sharedCohorts.length
    ? `Shared family mobile numbers: ${d.sharedCohorts.slice(0, 2).map((c) => `${c.mob} (${c.members.map((x) => x.name).join(', ')})`).join(' | ')}.`
    : 'Each beneficiary has a separate mobile number; ASHA calling queue ready.';
  const idSummary = Object.entries(d.idCounts).map(([k, v]) => `${k}: ${v}`).join(', ');

  const directives = [
    [
      `ALERT: MANDATORY 28-DAY DUE TARGET (${d.next28GlobalStr.toUpperCase()})`,
      urgent > 0
        ? `${urgent} beneficiaries require follow-up exactly 28 days later on ${d.next28GlobalStr}: ${immListText}. Mobilize via ASHA calling sheet.`
        : 'No beneficiaries require an immediate 28-day follow-up from this session.',
      [254, 242, 242], [185, 28, 28], [239, 68, 68]
    ],
    [
      `CATCH-UP MOBILIZATION (${delayedFocus.length} PRIORITY DELAYED)`,
      `${delayFocusText} Track next scheduled doses strictly in MCP cards & U-WIN portal.`,
      [255, 251, 235], [180, 83, 9], [245, 158, 11]
    ],
    [
      'FAMILY COHORTS & ASHA CALLING COORDINATION',
      `${cohortText} Coordinate house-to-house reminders prior to session day.`,
      [239, 246, 255], [30, 64, 175], [59, 130, 246]
    ],
    [
      'ID VERIFICATION & PORTAL DATA ACCURACY',
      `Photo IDs: ${idSummary}. Mobile connectivity: ${d.mobileVerifiedPct}% linked. Verify exact dose fields in U-WIN.`,
      [240, 253, 244], [21, 128, 61], [34, 197, 94]
    ]
  ];

  let cardDY = ySplit + 5;
  const cardDH = 13.0;
  directives.forEach(([dTitle, dText, bg, fg, border]) => {
    doc.setFillColor(...bg);
    doc.setDrawColor(...border);
    doc.rect(xRight, cardDY, rightW, cardDH, 'FD');
    doc.setFillColor(...border);
    doc.rect(xRight, cardDY, 2.0, cardDH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...fg);
    doc.text(safePdfText(dTitle), xRight + 3.5, cardDY + 1.4, { baseline: 'top' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(safePdfText(dText), rightW - 5.5).slice(0, 3);
    doc.text(wrapped, xRight + 3.5, cardDY + 4.7, { baseline: 'top', lineHeightFactor: 1.28 });

    cardDY += cardDH + 1.4;
  });

  // Bottom Demographics Bar
  const yDemo = Math.min(187, Math.max(vaxBottomY, cardDY) + 2.5);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(10, yDemo, 277, 10, 'FD');
  doc.setFillColor(11, 28, 57);
  doc.rect(10, yDemo, 2.5, 10, 'F');

  const totalBen = Math.max(1, d.totalBeneficiaries);
  const pInf = ((infants / totalBen) * 100).toFixed(1);
  const pChi = ((children / totalBen) * 100).toFixed(1);
  const pPw = ((pw / totalBen) * 100).toFixed(1);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(11, 28, 57);
  doc.text('DATA INTEGRITY & DEMOGRAPHIC PROFILE SUMMARY:', 14, yDemo + 1.8, { baseline: 'top' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    safePdfText(`Beneficiary Distribution: Infants ${pInf}% (${infants}) | Children ${pChi}% (${children}) | Pregnant Women ${pPw}% (${pw})  --  Photo ID: ${idSummary}  --  Mobile Linked: ${d.mobileVerifiedPct}%`),
    14,
    yDemo + 5.3,
    { baseline: 'top' }
  );

  // ===========================================================================
  // PAGE 2+: MASTER BENEFICIARY LIST & DUE TRACKER (Calibrated Non-Overlapping Columns)
  // ===========================================================================
  doc.addPage();
  let p2Y = 15;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 28, 57);
  doc.text('5. BENEFICIARY-WISE MASTER LIST & FOLLOW-UP DUE TRACKER (COMPLETE DETAILS)', 10, p2Y, { baseline: 'top' });

  drawTextCell(
    208,
    p2Y - 0.5,
    79,
    6.5,
    `Total: ${d.totalBeneficiaries} | Immediate Due: ${urgent} | Routine: ${d.totalBeneficiaries - urgent}`,
    { align: 'center', fontStyle: 'bold', fontSize: 7, textColor: [30, 58, 138], fillColor: [224, 231, 255], drawColor: [199, 210, 254] }
  );

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Inclusive Age (DOB=Day 1) | Red Highlight = Immediate 28-Day Target (${d.next28GlobalStr})`,
    10,
    p2Y + 6.0,
    { baseline: 'top' }
  );
  p2Y += 10.5;

  // Total = 277 mm (widened Mobile No. to 18mm and Photo ID Type to 28mm so zero overlap)
  const p2Widths = [6, 24, 22, 19, 15, 12, 18, 28, 15, 58, 60];
  const p2Headers = [
    '#', 'Beneficiary Name', 'Mother / Guardian', 'Category', 'DOB', 'Age',
    'Mobile No.', 'Photo ID Type', 'Photo ID No.', "Vaccines Given (Today)", 'Next Due & Target Date'
  ];
  const p2Aligns = ['center', 'left', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'left', 'left'];

  const drawP2TableHeader = (yPos) => {
    let hx = 10;
    p2Headers.forEach((h, i) => {
      drawTextCell(hx, yPos, p2Widths[i], 5.5, h, {
        align: p2Aligns[i],
        fontStyle: 'bold',
        fontSize: 6.7,
        textColor: [255, 255, 255],
        fillColor: [11, 28, 57],
        drawColor: [11, 28, 57],
        padX: 1.0
      });
      hx += p2Widths[i];
    });
    return yPos + 5.5;
  };

  p2Y = drawP2TableHeader(p2Y);

  d.beneficiaries.forEach((b, idx) => {
    if (p2Y > 184) {
      doc.addPage();
      p2Y = drawP2TableHeader(15);
    }
    const bg = idx % 2 === 1 ? [248, 250, 252] : [255, 255, 255];
    const dueText = b.nextDose ? `${b.nextDate}: ${b.nextDose}` : (b.nextDate || '-');
    const rowTexts = [
      String(b.sno), b.name, b.guardian, b.type, b.dob, b.age,
      b.mob, b.idType, b.idNum, b.givenSummary || '-', dueText
    ];
    const fontStyles = new Array(11).fill('normal');
    const textColors = new Array(11).fill(null);
    if (b.isImmediate) {
      fontStyles[10] = 'bold';
      textColors[10] = [185, 28, 28];
    }

    p2Y += drawWrappedTableRow(10, p2Y, p2Widths, rowTexts, p2Aligns, [7, 9, 10], {
      fontSize: 6.2,
      lineH: 3.3,
      minH: 5.2,
      fillColor: bg,
      fontStyles,
      textColors
    });
  });

  if (p2Y + 8 > 196) {
    doc.addPage();
    p2Y = 15;
  } else {
    p2Y += 2.5;
  }
  drawTextCell(
    10,
    p2Y,
    277,
    6.5,
    `REGISTER SUMMARY: ${d.totalBeneficiaries} Records Verified | ${urgent} Immediate Actions Highlighted in Red | Generated for ${facility} - ${site}`,
    { fontStyle: 'bold', fontSize: 6.8, textColor: [15, 23, 42], fillColor: [241, 245, 249], drawColor: [203, 213, 225], padX: 3 }
  );

  // ===========================================================================
  // PAGE 3+: DELAYED VACCINATIONS & IMMUNIZATION CATCH-UP ACTION TRACKER
  // ===========================================================================
  doc.addPage();
  let p3Y = 15;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 28, 57);
  doc.text('6. DELAYED VACCINATIONS & IMMUNIZATION CATCH-UP ACTION TRACKER', 10, p3Y, { baseline: 'top' });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Children vaccinated beyond standard UIP target age | Prioritized by delay duration for ANM & ASHA catch-up mobilization', 10, p3Y + 5.2, { baseline: 'top' });
  p3Y += 10.5;

  const ds = d.delayStats;
  const dCards = [
    ['TOTAL CHILDREN EVALUATED', String(ds.totalChildren), [239, 246, 255], [30, 64, 175], [59, 130, 246]],
    ['CRITICAL DELAY (>60 DAYS)', String(ds.critical), [254, 242, 242], [185, 28, 28], [239, 68, 68]],
    ['MODERATE DELAY (21-60 D)', String(ds.moderate), [255, 251, 235], [180, 83, 9], [245, 158, 11]],
    ['MILD / ON-TIME (<=20 DAYS)', `${ds.mild + ds.ontime} (${ds.ontime} On-Time)`, [240, 253, 244], [21, 128, 61], [34, 197, 94]]
  ];

  const dCardW = (277 - 3 * 3.5) / 4; // 66.625 mm
  dCards.forEach(([title, val, bg, fg, border], i) => {
    const cx = 10 + i * (dCardW + 3.5);
    doc.setFillColor(...bg);
    doc.setDrawColor(226, 232, 240);
    doc.rect(cx, p3Y, dCardW, 13.0, 'FD');
    doc.setFillColor(...border);
    doc.rect(cx, p3Y, dCardW, 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(title, cx + dCardW / 2, p3Y + 2.8, { align: 'center', baseline: 'top' });

    doc.setFontSize(10);
    doc.setTextColor(...fg);
    doc.text(val, cx + dCardW / 2, p3Y + 6.6, { align: 'center', baseline: 'top' });
  });
  p3Y += 16.0;

  // Total = 277 mm
  const p3Widths = [6, 25, 22, 16, 13, 49, 25, 22, 17, 82];
  const p3Headers = [
    '#', 'Child Name', 'Mother / Guardian', 'DOB', 'Age',
    'Vaccines Given (Today)', 'Delayed Dose (Due)', 'Delay Extent', 'Delay Status', 'Recommended Catch-Up Action'
  ];
  const p3Aligns = ['center', 'left', 'left', 'center', 'center', 'left', 'center', 'center', 'center', 'left'];

  const drawP3TableHeader = (yPos) => {
    let hx = 10;
    p3Headers.forEach((h, i) => {
      drawTextCell(hx, yPos, p3Widths[i], 5.5, h, {
        align: p3Aligns[i],
        fontStyle: 'bold',
        fontSize: 6.7,
        textColor: [255, 255, 255],
        fillColor: [11, 28, 57],
        drawColor: [11, 28, 57],
        padX: 1.0
      });
      hx += p3Widths[i];
    });
    return yPos + 5.5;
  };

  p3Y = drawP3TableHeader(p3Y);

  if (d.delayedChildren.length === 0) {
    drawTextCell(10, p3Y, 277, 7, 'No infant or child records available for UIP delay evaluation.', {
      align: 'center', fontStyle: 'italic', fontSize: 7, textColor: [100, 116, 139], fillColor: [248, 250, 252]
    });
    p3Y += 7;
  } else {
    d.delayedChildren.forEach((c, idx) => {
      if (p3Y > 180) {
        doc.addPage();
        p3Y = drawP3TableHeader(15);
      }
      const bg = idx % 2 === 1 ? [248, 250, 252] : [255, 255, 255];
      let statusColor = [21, 128, 61];
      if (c.delayStatus === 'CRITICAL') statusColor = [185, 28, 28];
      else if (c.delayStatus === 'MODERATE') statusColor = [180, 83, 9];
      else if (c.delayStatus === 'MILD') statusColor = [30, 64, 175];

      const rowTexts = [
        String(idx + 1), c.name, c.guardian, c.dob, c.age,
        c.givenSummary || '-', c.delayedDisplay, c.delayDesc, c.delayStatus, c.action
      ];
      const fontStyles = ['normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'bold', 'bold', 'normal'];
      const textColors = [null, null, null, null, null, null, null, statusColor, statusColor, null];

      p3Y += drawWrappedTableRow(10, p3Y, p3Widths, rowTexts, p3Aligns, [5, 9], {
        fontSize: 6.2,
        lineH: 3.3,
        minH: 5.0,
        fillColor: bg,
        fontStyles,
        textColors
      });
    });
  }

  // Dynamic Field Catch-Up Action Protocol Box
  if (p3Y + 20 > 197) {
    doc.addPage();
    p3Y = 15;
  } else {
    p3Y += 3;
  }
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(10, p3Y, 277, 16.5, 'FD');
  doc.setFillColor(11, 28, 57);
  doc.rect(10, p3Y, 2.5, 16.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(11, 28, 57);
  doc.text(`FIELD CATCH-UP ACTION PROTOCOL FOR ANM & ASHA WORKERS (${site}):`, 14, p3Y + 1.5, { baseline: 'top' });

  const critChildren = d.delayedChildren.filter((c) => c.delayStatus === 'CRITICAL');
  const modChildren = d.delayedChildren.filter((c) => c.delayStatus === 'MODERATE');
  const protoPoints = [
    critChildren.length
      ? `CRITICAL PRIORITY (${critChildren.length}): ${critChildren.slice(0, 3).map((c) => `${c.name} (${c.age}, ${c.delayedDisplay} ${c.delayDesc})`).join('; ')} - ensure MCP card update & scheduled booster tracking.`
      : 'CRITICAL PRIORITY: Zero critical (>60D) delays recorded in this session; continue routine UIP tracking.',
    modChildren.length
      ? `MODERATE CATCH-UP (${modChildren.length}): ${modChildren.slice(0, 3).map((c) => `${c.name} (${c.age}, ${c.delayedDisplay} ${c.delayDesc})`).join('; ')} - ASHA mobilization active for next due dose.`
      : 'MODERATE CATCH-UP: Zero moderate (21-60D) delays recorded; maintain 4-week session follow-ups.',
    urgent > 0
      ? `28-DAY DUE MOBILIZATION (${d.next28GlobalStr}): Strictly mobilize ${urgent} due beneficiaries (${d.immediateFollowups.slice(0, 4).map((b) => b.name).join(', ')}) on target date.`
      : '28-DAY DUE MOBILIZATION: No immediate 28-day follow-up doses due from this session.'
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(71, 85, 105);
  protoPoints.forEach((pt, i) => {
    doc.text(`* ${safePdfText(pt).slice(0, 155)}`, 14, p3Y + 5.0 + i * 3.6, { baseline: 'top' });
  });

  // Stamp Running Headers (Page 2+) & Dynamic Footers (All Pages)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (p > 1) {
      drawRunningHeader(p);
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(10, 200, 287, 200);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Universal Immunization Programme (U-WIN) | Government Health Record | ${facility} - ${site}`, 10, 202, { baseline: 'top' });
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p}/${totalPages}`, 287, 202, { align: 'right', baseline: 'top' });
  }

  doc.save(`U-WIN_Vaccination_Daily_Report_${sessionDate.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
}

// ----------------------------------------------------------------------------
// Event Wiring & Boot
// ----------------------------------------------------------------------------
function syncHeaderHeight() {
  const hdr = document.querySelector('.app-header');
  if (hdr) {
    document.documentElement.style.setProperty('--header-h', `${hdr.offsetHeight}px`);
  }
}

function resetReportView() {
  appData = null;
  currentFilter = 'all';
  currentSearch = '';
  currentAshaFilter = 'immediate';
  document.getElementById('searchBeneficiary').value = '';
  document.querySelectorAll('#beneficiaryFilters .chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.filter === 'all');
  });
  document.querySelectorAll('#ashaFilters .chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.ashaFilter === 'immediate');
  });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === 'dashboard');
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === 'tab-dashboard');
  });
  setReportVisible(false);
  hideBanner();
  syncHeaderHeight();
}

document.addEventListener('DOMContentLoaded', () => {
  // Always start on the upload screen so user uploads Excel every session
  setReportVisible(false);
  syncHeaderHeight();
  window.addEventListener('resize', syncHeaderHeight);

  // Bottom Tab Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      document.getElementById(`tab-${targetTab}`).classList.add('active');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // Search & Filters (Master Tab)
  document.getElementById('searchBeneficiary').addEventListener('input', (e) => {
    currentSearch = e.target.value;
    renderBeneficiariesTab();
  });

  document.getElementById('beneficiaryFilters').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    document.querySelectorAll('#beneficiaryFilters .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    currentFilter = chip.dataset.filter;
    renderBeneficiariesTab();
  });

  // Copy Mobile Number across Master & Delayed Tabs (subtle green highlight, no text change)
  document.getElementById('reportWorkspace').addEventListener('click', async (e) => {
    const btn = e.target.closest('.copy-phone-btn');
    if (!btn) return;
    const phone = btn.dataset.phone;
    if (!phone) return;
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(phone);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = phone;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }
    if (copied) {
      btn.classList.add('copied');
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(() => {
        btn.classList.remove('copied');
      }, 900);
    }
  });

  // ASHA Filter
  document.getElementById('ashaFilters').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    document.querySelectorAll('#ashaFilters .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    currentAshaFilter = chip.dataset.ashaFilter;
    renderAshaTab();
  });

  // PDF Export
  document.getElementById('exportPdfBtn').addEventListener('click', exportPdfReport);

  // Clear Current Report
  document.getElementById('clearReportBtn').addEventListener('click', resetReportView);

  // Excel File Upload (Client-side via SheetJS, strict U-WIN .xlsx/.xls check)
  document.getElementById('excelUploadInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      if (!/\.(xlsx|xls)$/i.test(file.name)) {
        throw new Error('Only U-WIN Excel (.xlsx / .xls) files are supported.');
      }
      if (typeof XLSX === 'undefined') {
        throw new Error('Excel parser library is still loading or offline. Please check internet connection.');
      }
      const buf = await file.arrayBuffer();
      let wb;
      try {
        wb = XLSX.read(buf, { type: 'array' });
      } catch {
        throw new Error('Unable to read Excel file. Please upload a valid VaccinatedBeneficieryList (.xlsx) file.');
      }
      if (!wb.SheetNames || wb.SheetNames.length === 0) {
        throw new Error('No worksheet found inside this Excel file.');
      }
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: false, defval: null });
      appData = parseUwinRows(rows, file.name);
      renderAll();
      showBanner(`Loaded: ${file.name} (${appData.totalBeneficiaries} beneficiaries)`, false, true);
    } catch (err) {
      showBanner(`Upload failed: ${err.message}`, true, Boolean(appData));
      syncHeaderHeight();
    } finally {
      e.target.value = '';
    }
  });
});
