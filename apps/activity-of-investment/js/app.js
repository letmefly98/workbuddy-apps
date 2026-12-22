'use strict';

/* ================================================================
 * 投资资金动态 —— 数据与交互
 * 数据直连 Supabase（invest schema），团队成员共享同一本账
 * ================================================================ */

const MEMBER_COLORS = ['#d6403a', '#3f6bb5', '#4f8f6b', '#b8860b', '#8a5fb0', '#c96a3d'];

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

/* ---------------- Supabase 连接配置 ---------------- */
const SUPABASE_URL = 'https://jrpuvqqkleqkcsebtgvx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpycHV2cXFrbGVxa2NzZWJ0Z3Z4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg0NDUwNjMsImV4cCI6MjEwNDAyMTA2M30.PMfBSwR-Y2nIRg6c6jqMND8hpdFQZ80WmmdiMwqRgCo';
const SCHEMA = 'invest';
const REST = SUPABASE_URL + '/rest/v1';

let state = { members: [], investments: [], returns: [], sells: [], funds: [] };
let ui = { filter: 'all', tab: 'overview', retDate: '' };

/* ---------------- 云端同步（Supabase） ---------------- */
function apiHeaders() {
  return {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
    'Accept-Profile': SCHEMA,    // 读取(GET)指定 schema
    'Content-Profile': SCHEMA,   // 写入(POST/PATCH/DELETE)指定 schema
    'Content-Type': 'application/json',
  };
}

async function apiFetch(path, opts) {
  const res = await fetch(REST + path, opts);
  if (!res.ok) {
    let msg = 'HTTP ' + res.status;
    try { const j = await res.json(); if (j && j.message) msg = j.message; } catch (e) { /* ignore */ }
    throw new Error(msg);
  }
  return res;
}

async function apiSelect(path) {
  const res = await apiFetch(path, { headers: apiHeaders() });
  return res.json();
}

async function apiInsert(table, row) {
  await apiFetch('/' + table, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(row) });
}

async function apiUpdate(table, id, patch) {
  await apiFetch('/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: apiHeaders(), body: JSON.stringify(patch) });
}

async function apiDelete(table, id) {
  await apiFetch('/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: apiHeaders() });
}

async function apiInsertFund(name) {
  try {
    await fetch(REST + '/funds', {
      method: 'POST',
      headers: { ...apiHeaders(), 'Prefer': 'resolution=ignore-duplicates' },
      body: JSON.stringify({ name }),
    });
  } catch (e) { /* 常用基金是便捷功能，失败静默 */ }
}

/* 行映射：DB(snake_case) <-> 应用(camelCase) */
function invToRow(o) {
  return {
    id: o.id, member_id: o.memberId, fund: o.fund, invest_date: o.investDate,
    amount: o.amount, deduction: o.deduction, paid: o.paid, status: o.status,
    confirm_date: o.confirmDate, fee: o.fee, confirmed_amount: o.confirmedAmount,
  };
}
function invFromRow(r) {
  return {
    id: r.id, memberId: r.member_id, fund: r.fund, investDate: r.invest_date,
    amount: r.amount, deduction: r.deduction, paid: r.paid, status: r.status,
    confirmDate: r.confirm_date, fee: r.fee, confirmedAmount: r.confirmed_amount,
  };
}
let returnsHasType = true;   // 由 loadAll 按线上表结构探测，未迁移时写入不带 type 字段

function retToRow(o) {
  const row = { id: o.id, member_id: o.memberId, fund: o.fund, date: o.date, amount: o.amount };
  if (returnsHasType) row.type = o.type === 'dividend' ? 'dividend' : 'daily';
  return row;
}
function retFromRow(r) {
  return { id: r.id, memberId: r.member_id, fund: r.fund, date: r.date, amount: r.amount, type: r.type === 'dividend' ? 'dividend' : 'daily' };
}

let sellsReady = false;   // invest.sells 表未建时降级运行

function sellToRow(o) {
  return {
    id: o.id, member_id: o.memberId, fund: o.fund, date: o.date,
    fee: o.fee, confirm_date: o.confirmDate || null,
    confirmed_amount: o.confirmedAmount || null,
  };
}
function sellFromRow(r) {
  return {
    id: r.id, memberId: r.member_id, fund: r.fund, date: r.date,
    fee: Number(r.fee || 0), confirmDate: r.confirm_date || '',
    confirmedAmount: Number(r.confirmed_amount || 0),
    status: r.confirm_date ? 'confirmed' : 'pending',
  };
}

let lastRawSig = null;

async function loadAll() {
  let sellsOk = true;
  const [members, investments, returns, funds, sells] = await Promise.all([
    apiSelect('/members?select=*&order=created_at,id'),
    apiSelect('/investments?select=*&order=id'),
    apiSelect('/returns?select=*&order=id'),
    apiSelect('/funds?select=*&order=name'),
    apiSelect('/sells?select=*&order=id').catch(() => { sellsOk = false; return []; }),
  ]);
  sellsReady = sellsOk;
  if (!Array.isArray(sells)) sells = [];
  returnsHasType = !returns.length || Object.prototype.hasOwnProperty.call(returns[0], 'type');
  lastRawSig = JSON.stringify({ members, investments, returns, funds, sells });
  return {
    members: members.map(m => ({ id: m.id, name: m.name, color: m.color })),
    investments: investments.map(invFromRow),
    returns: returns.map(retFromRow),
    sells: sells.map(sellFromRow),
    funds: funds.map(f => f.name),
  };
}

function showSyncHint(msg) {
  const el = $('#syncStatus');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(showSyncHint._t);
  showSyncHint._t = setTimeout(() => el.classList.remove('visible'), 3200);
}

async function refreshFromServer(notify) {
  try {
    state = await loadAll();
    renderAll();
    if (notify) showSyncHint('已同步最新数据');
  } catch (e) { /* 忽略 */ }
}

async function boot() {
  showSyncHint('正在连接云端…');
  try {
    state = await loadAll();
  } catch (e) {
    state = { members: [], investments: [], returns: [], funds: [] };
    showSyncHint('连接云端失败，请检查网络后刷新');
  }
  initCharts();
  renderAll();
  startSync();
}

// 轮询：每 8 秒检测他人更新（编辑弹窗打开时跳过，避免打断操作）
function startSync() {
  setInterval(async () => {
    if (!overlay.hidden) return;
    try {
      const before = lastRawSig;
      const fresh = await loadAll();
      if (lastRawSig !== before) {
        state = fresh;
        renderAll();
        if (before !== null) showSyncHint('已同步最新数据');
      }
    } catch (e) { /* 忽略 */ }
  }, 8000);
}

/* ---------------- 工具 ---------------- */
function fmt(n) {
  const v = Number(n);
  if (!isFinite(v)) return '--';
  return v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtSigned(n) {
  const v = Number(n);
  if (!isFinite(v)) return '--';
  return (v > 0 ? '+' : '') + fmt(v);
}

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function memberById(id) { return state.members.find(m => m.id === id) || { name: '未知成员', color: '#8e8e93' }; }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function round2(n) { return Math.round(Number(n) * 100) / 100; }

/* ---------------- 数据视图（按成员筛选） ---------------- */
function visibleInvestments() {
  return ui.filter === 'all' ? state.investments : state.investments.filter(i => i.memberId === ui.filter);
}

function visibleReturns() {
  return ui.filter === 'all' ? state.returns : state.returns.filter(r => r.memberId === ui.filter);
}

/* 收益记录 tab 的日期筛选（不影响统计卡与图表）：空 = 全部，有值 = 只看这一天 */
function filteredReturns() {
  if (!ui.retDate) return visibleReturns();
  return visibleReturns().filter(r => r.date === ui.retDate);
}

/* 把 ui 中的筛选状态同步到筛选栏控件 */
function syncReturnFilterUI() {
  const input = $('#returnDateFilter');
  if (input && input.value !== ui.retDate) input.value = ui.retDate;
  const clearBtn = $('#btnClearReturnFilter');
  if (clearBtn) clearBtn.hidden = !ui.retDate;
}

/* ---------------- 汇总统计 ---------------- */
function computeStats() {
  const inv = visibleInvestments();
  const ret = visibleReturns();
  const confirmed = inv.filter(i => i.status === 'confirmed');

  const invested = round2(inv.reduce((s, i) => s + Number(i.amount || 0), 0));
  const paid = round2(inv.reduce((s, i) => s + Number(i.paid || 0), 0));
  const deductionSum = round2(inv.reduce((s, i) => s + Number(i.deduction || 0), 0));
  const confirmedSum = round2(confirmed.reduce((s, i) => s + Number(i.confirmedAmount || 0), 0));
  const sellRows = state.sells.filter(s => ui.filter === 'all' || s.memberId === ui.filter);
  const soldAmount = round2(sellRows.filter(s => s.status === 'confirmed').reduce((s, x) => s + Number(x.confirmedAmount || 0), 0));
  const pendingSell = sellRows.filter(s => s.status !== 'confirmed').length;
  const holding = round2(Math.max(0, confirmedSum - soldAmount));
  const cumReturn = round2(ret.reduce((s, r) => s + Number(r.amount || 0), 0));

  let lastDay = null;
  let lastDaySum = 0;
  const byDate = {};
  ret.forEach(r => { byDate[r.date] = round2((byDate[r.date] || 0) + Number(r.amount || 0)); });
  const dates = Object.keys(byDate).sort();
  if (dates.length) { lastDay = dates[dates.length - 1]; lastDaySum = byDate[lastDay]; }

  const rate = confirmedSum > 0 ? cumReturn / confirmedSum : null;
  const pending = inv.filter(i => i.status === 'pending').length;

  return { invested, paid, deductionSum, confirmedSum, soldAmount, pendingSell, holding, cumReturn, lastDay, lastDaySum, rate, pending, count: inv.length };
}

function memberStats(memberId) {
  const inv = state.investments.filter(i => i.memberId === memberId);
  const ret = state.returns.filter(r => r.memberId === memberId);
  const confirmed = inv.filter(i => i.status === 'confirmed');
  const invested = round2(inv.reduce((s, i) => s + Number(i.amount || 0), 0));
  const paid = round2(inv.reduce((s, i) => s + Number(i.paid || 0), 0));
  const confirmedSum = round2(confirmed.reduce((s, i) => s + Number(i.confirmedAmount || 0), 0));
  const cumReturn = round2(ret.reduce((s, r) => s + Number(r.amount || 0), 0));
  const rate = confirmedSum > 0 ? cumReturn / confirmedSum : null;
  return { invested, paid, confirmedSum, cumReturn, rate };
}

/* 每日收益序列（合计） */
function dailyReturnSeries() {
  const byDate = {};
  visibleReturns().forEach(r => {
    const d = byDate[r.date] || (byDate[r.date] = { total: 0, dividend: 0 });
    const a = Number(r.amount || 0);
    d.total = round2(d.total + a);
    if (r.type === 'dividend') d.dividend = round2(d.dividend + a);
  });
  return Object.keys(byDate).sort().map(d => ({
    date: d,
    value: byDate[d].total,                                  // 柱子仍用合计
    daily: round2(byDate[d].total - byDate[d].dividend),     // tooltip 拆分
    dividend: byDate[d].dividend,
  }));
}

/* 累计趋势序列：持仓成本 = 已确认投入 − 已确认卖出成本（按确认日期） */
function cumulativeSeries() {
  const events = [];
  visibleInvestments().forEach(i => {
    if (i.status === 'confirmed' && i.confirmDate) {
      events.push({ date: i.confirmDate, holding: Number(i.confirmedAmount || 0) });
    }
  });
  state.sells.forEach(s => {
    if (ui.filter !== 'all' && s.memberId !== ui.filter) return;
    if (s.status === 'confirmed' && s.confirmDate) {
      events.push({ date: s.confirmDate, holding: -Number(s.confirmedAmount || 0) });
    }
  });
  visibleReturns().forEach(r => events.push({ date: r.date, ret: Number(r.amount || 0) }));

  const dates = [...new Set(events.map(e => e.date))].sort();
  let holding = 0, cumR = 0;
  return dates.map(d => {
    events.filter(e => e.date === d).forEach(e => {
      if (e.holding != null) holding = round2(Math.max(0, holding + e.holding));
      if (e.ret != null) cumR = round2(cumR + e.ret);
    });
    return { date: d, holding, ret: cumR };
  });
}

/* ---------------- 图表 ---------------- */
let chartDaily = null;
let chartCum = null;
const UP = '#d6403a';
const DOWN = '#1f9d63';

function initCharts() {
  chartDaily = echarts.init($('#chartDaily'));
  chartCum = echarts.init($('#chartCum'));
  window.addEventListener('resize', () => { chartDaily && chartDaily.resize(); chartCum && chartCum.resize(); });
}

function renderCharts() {
  const daily = dailyReturnSeries();
  const labelStyle = { color: '#8e8e93', fontSize: 11, fontFamily: 'inherit' };

  chartDaily.setOption({
    grid: { left: 46, right: 16, top: 20, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#fff',
      borderColor: '#e8e8e4',
      textStyle: { color: '#1d1d1f', fontSize: 12 },
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(0,0,0,0.04)' } },
      formatter: params => {
        const p = params && params[0];
        if (!p) return '';
        const d = daily[p.dataIndex];
        const c = v => v >= 0 ? UP : DOWN;
        return `<div style="font-weight:600;margin-bottom:4px">${esc(d.date)}</div>` +
          `<div>收益　<span style="color:${c(d.daily)}">${fmtSigned(d.daily)} 元</span></div>` +
          `<div>分红　<span style="color:${c(d.dividend)}">${fmtSigned(d.dividend)} 元</span></div>` +
          `<div style="border-top:1px solid #e8e8e4;margin-top:4px;padding-top:4px">合计　<span style="color:${c(d.value)}">${fmtSigned(d.value)} 元</span></div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: daily.map(d => d.date.slice(5)),
      axisLine: { lineStyle: { color: '#e8e8e4' } },
      axisTick: { show: false },
      axisLabel: labelStyle,
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f0f0ec' } },
      axisLabel: labelStyle,
    },
    series: [{
      type: 'bar',
      data: daily.map(d => ({
        value: d.value,
        itemStyle: { color: d.value >= 0 ? UP : DOWN, borderRadius: [3, 3, 0, 0] },
      })),
      barMaxWidth: 32,
    }],
  }, true);

  const cum = cumulativeSeries();
  chartCum.setOption({
    grid: { left: 46, right: 16, top: 36, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: v => fmt(v) + ' 元',
      backgroundColor: '#fff',
      borderColor: '#e8e8e4',
      textStyle: { color: '#1d1d1f', fontSize: 12 },
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 14,
      itemHeight: 2,
      textStyle: { color: '#52525b', fontSize: 11 },
    },
    xAxis: {
      type: 'category',
      data: cum.map(d => d.date.slice(5)),
      axisLine: { lineStyle: { color: '#e8e8e4' } },
      axisTick: { show: false },
      axisLabel: labelStyle,
      boundaryGap: false,
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f0f0ec' } },
      axisLabel: labelStyle,
    },
    series: [
      {
        name: '当前持仓成本',
        type: 'line',
        data: cum.map(d => d.holding),
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: '#52525b' },
        itemStyle: { color: '#52525b' },
      },
      {
        name: '累计收益',
        type: 'line',
        data: cum.map(d => d.ret),
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: '#b8860b' },
        itemStyle: { color: '#b8860b' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(184,134,11,0.12)' },
              { offset: 1, color: 'rgba(184,134,11,0)' },
            ],
          },
        },
      },
    ],
  }, true);
}

/* ---------------- 渲染：统计卡 ---------------- */
function renderStats() {
  const s = computeStats();
  const rateTxt = s.rate == null ? '--' : (s.rate > 0 ? '+' : '') + (s.rate * 100).toFixed(2) + '%';
  const rateCls = s.rate == null ? '' : (s.rate >= 0 ? 'up' : 'down');

  $('#statsRow').innerHTML = `
    <div class="stat-card"><div class="stat-label">当前持仓</div>
      <div class="stat-value">${fmt(s.holding)}</div>
      <div class="stat-sub">累计投入 ${fmt(s.invested)} · 已卖出 ${fmt(s.soldAmount)}${s.pendingSell ? ' · 卖出待确认 ' + s.pendingSell + ' 笔' : ''}</div></div>
    <div class="stat-card"><div class="stat-label">实付金额</div>
      <div class="stat-value">${fmt(s.paid)}</div>
      <div class="stat-sub">含福利抵扣 ${fmt(s.deductionSum)} 元</div></div>
    <div class="stat-card"><div class="stat-label">确认金额</div>
      <div class="stat-value">${fmt(s.confirmedSum)}</div>
      <div class="stat-sub">已确认份额对应的金额</div></div>
    <div class="stat-card"><div class="stat-label">累计收益</div>
      <div class="stat-value ${s.cumReturn >= 0 ? 'up' : 'down'}">${fmtSigned(s.cumReturn)}</div>
      <div class="stat-sub">最新一日（${s.lastDay ? s.lastDay.slice(5) : '--'}）${s.lastDay != null ? fmtSigned(s.lastDaySum) : '--'} 元</div></div>
    <div class="stat-card"><div class="stat-label">收益率</div>
      <div class="stat-value ${rateCls}">${rateTxt}</div>
      <div class="stat-sub">累计收益 / 确认金额</div></div>`;
}

/* ---------------- 渲染：成员概览 ---------------- */
function renderMemberCards() {
  const list = ui.filter === 'all' ? state.members : state.members.filter(m => m.id === ui.filter);
  if (!list.length) {
    $('#memberCards').innerHTML = emptyHTML('暂无成员，请到「成员与数据」添加');
    return;
  }
  $('#memberCards').innerHTML = list.map(m => {
    const s = memberStats(m.id);
    const rateTxt = s.rate == null ? '--' : (s.rate > 0 ? '+' : '') + (s.rate * 100).toFixed(2) + '%';
    const rateCls = s.rate == null ? '' : (s.rate >= 0 ? 'up' : 'down');
    return `<div class="member-card">
      <div class="member-card-head"><span class="member-dot" style="background:${m.color}"></span><strong>${esc(m.name)}</strong></div>
      <div class="member-card-grid">
        <div class="mc-item"><div class="k">累计投入</div><div class="v">${fmt(s.invested)}</div></div>
        <div class="mc-item"><div class="k">确认金额</div><div class="v">${fmt(s.confirmedSum)}</div></div>
        <div class="mc-item"><div class="k">累计收益</div><div class="v ${s.cumReturn >= 0 ? 'up' : 'down'}">${fmtSigned(s.cumReturn)}</div></div>
        <div class="mc-item"><div class="k">实付合计</div><div class="v">${fmt(s.paid)}</div></div>
        <div class="mc-item"><div class="k">收益率</div><div class="v ${rateCls}">${rateTxt}</div></div>
      </div>
    </div>`;
  }).join('');
}

function emptyHTML(text) {
  return `<div class="empty"><div class="empty-icon"></div><p>${esc(text)}</p></div>`;
}

/* ---------------- 渲染：投入记录表 ---------------- */
function renderInvestTable() {
  const list = visibleInvestments().slice().sort((a, b) => (b.investDate || '').localeCompare(a.investDate || ''));
  $('#investCount').textContent = list.length ? `共 ${list.length} 笔` : '';
  if (!list.length) {
    $('#investBody').innerHTML = `<tr><td colspan="11">${emptyHTML('暂无投入记录，点击右上角「记一笔投入」开始')}</td></tr>`;
    return;
  }
  $('#investBody').innerHTML = list.map(i => {
    const m = memberById(i.memberId);
    const confirmed = i.status === 'confirmed';
    return `<tr>
      <td><span class="member-dot" style="display:inline-block;vertical-align:1px;margin-right:6px;background:${m.color}"></span>${esc(m.name)}</td>
      <td class="fund-cell" title="${esc(i.fund)}">${esc(i.fund)}</td>
      <td>${esc(i.investDate)}</td>
      <td class="num">${fmt(i.amount)}</td>
      <td class="num">${fmt(i.deduction)}</td>
      <td class="num">${fmt(i.paid)}</td>
      <td><span class="pill ${confirmed ? 'confirmed' : 'pending'}">${confirmed ? '已确认' : '待确认'}</span></td>
      <td class="num">${confirmed ? fmt(i.fee) : '--'}</td>
      <td class="num">${confirmed ? fmt(i.confirmedAmount) : '--'}</td>
      <td>${confirmed ? esc(i.confirmDate) : '--'}</td>
      <td class="ops">
        ${confirmed ? '' : `<button class="link-btn" data-action="confirm-invest" data-id="${i.id}">确认</button>`}
        <button class="link-btn" data-action="edit-invest" data-id="${i.id}">编辑</button>
        <button class="link-btn danger" data-action="del-invest" data-id="${i.id}">删除</button>
      </td>
    </tr>`;
  }).join('');
}

/* ---------------- 渲染：收益记录表 ---------------- */
function renderReturnTable() {
  syncReturnFilterUI();
  const list = filteredReturns().slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const sum = round2(list.reduce((s, r) => s + Number(r.amount || 0), 0));
  const rangeTxt = ui.retDate ? `日期 ${ui.retDate}` : '全部日期';
  $('#returnCount').textContent = list.length
    ? `共 ${list.length} 条 · 合计 ${fmtSigned(sum)} 元 · ${rangeTxt}`
    : `共 0 条 · ${rangeTxt}`;
  if (!list.length) {
    const filtered = !!ui.retDate && visibleReturns().length > 0;
    const text = filtered
      ? '这一天没有收益记录，换个日期或点「清除筛选」'
      : '暂无收益记录，点击右上角「记一笔收益」录入每日收益';
    $('#returnBody').innerHTML = `<tr><td colspan="6">${emptyHTML(text)}</td></tr>`;
    return;
  }
  const dayTotals = {};
  list.forEach(r => { dayTotals[r.date] = round2((dayTotals[r.date] || 0) + Number(r.amount || 0)); });
  $('#returnBody').innerHTML = list.map(r => {
    const m = memberById(r.memberId);
    const v = Number(r.amount);
    const isDiv = r.type === 'dividend';
    const fundCell = isDiv
      ? `<td class="fund-cell with-tag" title="${esc(r.fund)}"><span class="fund-name">${esc(r.fund)}</span> <span class="pill dividend">分红</span></td>`
      : `<td class="fund-cell" title="${esc(r.fund)}">${esc(r.fund)}</td>`;
    return `<tr>
      <td>${esc(r.date)}</td>
      <td><span class="member-dot" style="display:inline-block;vertical-align:1px;margin-right:6px;background:${m.color}"></span>${esc(m.name)}</td>
      ${fundCell}
      <td class="num ${v >= 0 ? 'up' : 'down'}">${fmtSigned(v)}</td>
      <td class="num">${fmt(dayTotals[r.date])}</td>
      <td class="ops">
        <button class="link-btn" data-action="edit-return" data-id="${r.id}">编辑</button>
        <button class="link-btn danger" data-action="del-return" data-id="${r.id}">删除</button>
      </td>
    </tr>`;
  }).join('');
}

/* ---------------- 渲染：卖出记录表 ---------------- */
function renderSellTable() {
  const list = (ui.filter === 'all' ? state.sells : state.sells.filter(s => s.memberId === ui.filter))
    .slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const done = list.filter(s => s.status === 'confirmed');
  const pending = list.length - done.length;
  $('#sellCount').textContent = list.length
    ? `共 ${list.length} 笔 · 已确认 ${done.length} 笔 · 待确认 ${pending} 笔 · 确认金额合计 ${fmt(done.reduce((s, x) => s + Number(x.confirmedAmount || 0), 0))} 元`
    : '共 0 笔';
  if (!list.length) {
    $('#sellBody').innerHTML = `<tr><td colspan="7">${emptyHTML('暂无卖出记录，点击右上角「记一笔卖出」录入')}</td></tr>`;
    return;
  }
  $('#sellBody').innerHTML = list.map(s => {
    const m = memberById(s.memberId);
    const isPending = s.status !== 'confirmed';
    return `<tr>
      <td>${esc(s.date)}</td>
      <td><span class="member-dot" style="display:inline-block;vertical-align:1px;margin-right:6px;background:${m.color}"></span>${esc(m.name)}</td>
      <td class="fund-cell" title="${esc(s.fund)}">${esc(s.fund)}</td>
      <td class="num">${fmt(s.fee)}</td>
      <td class="num">${isPending ? '--' : fmt(s.confirmedAmount)}</td>
      <td>${esc(s.confirmDate || '待确认')}</td>
      <td class="ops">
        <button class="link-btn" data-action="edit-sell" data-id="${s.id}">编辑</button>
        <button class="link-btn danger" data-action="del-sell" data-id="${s.id}">删除</button>
      </td>
    </tr>`;
  }).join('');
}

/* ---------------- 渲染：基金统计表 ----------------
 * 按基金聚合投入与收益（受成员筛选影响），口径与顶部统计卡一致：
 * 收益率 = 累计收益 / 确认金额（已确认投入的 confirmed_amount 合计） */
function fundStats() {
  const map = {};
  const touch = f => {
    const k = String(f == null ? '' : f).trim() || '未指定基金';
    if (!map[k]) map[k] = { invested: 0, confirmedSum: 0, cumReturn: 0, dividendSum: 0, soldAmount: 0, retCount: 0, invCount: 0 };
    return map[k];
  };
  visibleInvestments().forEach(i => {
    const s = touch(i.fund);
    s.invested = round2(s.invested + Number(i.amount || 0));
    s.invCount++;
    if (i.status === 'confirmed') s.confirmedSum = round2(s.confirmedSum + Number(i.confirmedAmount || 0));
  });
  visibleReturns().forEach(r => {
    const s = touch(r.fund);
    s.cumReturn = round2(s.cumReturn + Number(r.amount || 0));
    if (r.type === 'dividend') s.dividendSum = round2(s.dividendSum + Number(r.amount || 0));
    s.retCount++;
  });
  state.sells.forEach(s => {
    if (ui.filter !== 'all' && s.memberId !== ui.filter) return;
    const row = touch(s.fund);
    if (s.status === 'confirmed') row.soldAmount = round2(row.soldAmount + Number(s.confirmedAmount || 0));
  });
  return Object.keys(map)
    .map(fund => {
      const s = map[fund];
      return {
        fund, invested: s.invested, confirmedSum: s.confirmedSum, cumReturn: s.cumReturn,
        dividendSum: s.dividendSum, soldAmount: s.soldAmount,
        holding: round2(Math.max(0, s.confirmedSum - s.soldAmount)),
        retCount: s.retCount, invCount: s.invCount,
        rate: s.confirmedSum > 0 ? s.cumReturn / s.confirmedSum : null,
      };
    })
    .sort((a, b) => b.cumReturn - a.cumReturn || b.invested - a.invested);
}

function renderFundStatTable() {
  const list = fundStats();
  const sum = round2(list.reduce((s, f) => s + f.cumReturn, 0));
  const invested = round2(list.reduce((s, f) => s + f.invested, 0));
  const confirmedSum = round2(list.reduce((s, f) => s + f.confirmedSum, 0));
  const rateTxt = confirmedSum > 0 ? (sum > 0 ? '+' : '') + (sum / confirmedSum * 100).toFixed(2) + '%' : '--';
  const who = ui.filter === 'all' ? '全部成员' : memberById(ui.filter).name;
  $('#fundStatCount').textContent = list.length
    ? `共 ${list.length} 只 · 合计 ${fmtSigned(sum)} 元 · 整体收益率 ${rateTxt} · ${who}`
    : '';
  if (!list.length) {
    $('#fundStatBody').innerHTML = `<tr><td colspan="8">${emptyHTML('暂无基金数据，录入投入或收益后自动生成统计')}</td></tr>`;
    return;
  }
  $('#fundStatBody').innerHTML = list.map(f => {
    const r = f.rate == null ? '--' : (f.rate > 0 ? '+' : '') + (f.rate * 100).toFixed(2) + '%';
    const v = f.cumReturn;
    const dv = f.dividendSum || 0;
    return `<tr>
      <td class="fund-cell" title="${esc(f.fund)}">${esc(f.fund)}</td>
      <td class="num">${fmt(f.invested)}</td>
      <td class="num">${fmt(f.confirmedSum)}</td>
      <td class="num ${v >= 0 ? 'up' : 'down'}">${fmtSigned(v)}</td>
      <td class="num ${dv > 0 ? 'up' : ''}">${dv > 0 ? fmtSigned(dv) : fmt(dv)}</td>
      <td class="num">${fmt(f.holding)}</td>
      <td class="num ${f.rate != null ? (f.rate >= 0 ? 'up' : 'down') : ''}">${r}</td>
      <td class="num">${f.retCount}</td>
    </tr>`;
  }).join('');
}

/* ---------------- 渲染：成员管理表 ---------------- */
function renderMemberTable() {  if (!state.members.length) {
    $('#memberBody').innerHTML = `<tr><td colspan="7">${emptyHTML('暂无成员，点击右上角「添加成员」')}</td></tr>`;
    return;
  }
  $('#memberBody').innerHTML = state.members.map(m => {
    const s = memberStats(m.id);
    const rateTxt = s.rate == null ? '--' : (s.rate > 0 ? '+' : '') + (s.rate * 100).toFixed(2) + '%';
    const rateCls = s.rate == null ? '' : (s.rate >= 0 ? 'up' : 'down');
    return `<tr>
      <td><span class="member-dot" style="display:inline-block;vertical-align:1px;margin-right:6px;background:${m.color}"></span><strong>${esc(m.name)}</strong></td>
      <td class="num">${fmt(s.invested)}</td>
      <td class="num">${fmt(s.paid)}</td>
      <td class="num">${fmt(s.confirmedSum)}</td>
      <td class="num ${s.cumReturn >= 0 ? 'up' : 'down'}">${fmtSigned(s.cumReturn)}</td>
      <td class="num ${rateCls}">${rateTxt}</td>
      <td class="ops">
        <button class="link-btn" data-action="edit-member" data-id="${m.id}">编辑</button>
        <button class="link-btn danger" data-action="del-member" data-id="${m.id}">删除</button>
      </td>
    </tr>`;
  }).join('');
}

/* ---------------- 渲染：筛选器与基金列表 ---------------- */
function renderFilter() {
  const sel = $('#memberFilter');
  const prev = ui.filter;
  sel.innerHTML = `<option value="all">全部成员</option>` +
    state.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  sel.value = state.members.some(m => m.id === prev) ? prev : 'all';
  ui.filter = sel.value;

  refreshFundList();
}

function renderAll() {
  renderFilter();
  renderStats();
  renderCharts();
  renderMemberCards();
  renderInvestTable();
  renderReturnTable();
  renderSellTable();
  renderFundStatTable();
  renderMemberTable();
  $('#brandDate').textContent = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
}

/* ================================================================
 * 模态框与表单
 * ================================================================ */
const overlay = $('#modalOverlay');
const modalForm = $('#modalForm');
const modalTitle = $('#modalTitle');
let modalSubmit = null;

function openModal(title, bodyHTML, onSubmit, submitLabel) {
  modalTitle.textContent = title;
  modalForm.innerHTML = bodyHTML + `
    <div class="form-actions">
      <button type="button" class="btn btn-ghost" data-modal-cancel>取消</button>
      <button type="submit" class="btn btn-primary">${esc(submitLabel || '保存')}</button>
    </div>`;
  modalSubmit = onSubmit;
  overlay.hidden = false;
  const first = modalForm.querySelector('input, select');
  if (first) setTimeout(() => first.focus(), 60);
}

function closeModal() {
  overlay.hidden = true;
  modalForm.innerHTML = '';
  modalSubmit = null;
}

function fieldHTML(name, label, inputHTML, opts) {
  const o = opts || {};
  return `<div class="field" data-field="${name}">
    <label>${esc(label)}</label>
    ${inputHTML}
    ${o.hint ? `<div class="hint">${o.hint}</div>` : ''}
    <div class="error"></div>
  </div>`;
}

function memberSelectHTML(name, selected) {
  return fieldHTML(name, '成员', `<select name="${name}" data-live="1">
    ${state.members.map(m => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
  </select>`);
}

function setFieldError(name, msg) {
  const f = modalForm.querySelector(`[data-field="${name}"]`);
  if (f) { f.classList.add('invalid'); $('.error', f).textContent = msg; }
}

function clearFieldErrors() { $$('.field.invalid', modalForm).forEach(f => f.classList.remove('invalid')); }

function getFormValue(name) {
  const el = modalForm.querySelector(`[name="${name}"]`);
  return el ? el.value.trim() : '';
}

/* ---- 基金列表（按成员过滤建议，仍允许手输新基金） ---- */
let fundFilterMode = 'invest';

function allFunds() {
  const funds = new Set(Array.isArray(state.funds) ? state.funds : []);
  state.investments.forEach(i => i.fund && funds.add(i.fund));
  state.returns.forEach(r => r.fund && funds.add(r.fund));
  state.sells.forEach(s => s.fund && funds.add(s.fund));
  return [...funds];
}

/* 当前持仓成本 = 已确认投入的确认金额 − 已确认卖出到账（按确认日期计，下限 0） */
function holdingCost(memberId, fund, excludeSellId) {
  let c = 0;
  state.investments.forEach(i => {
    if (i.memberId === memberId && i.fund === fund && i.status === 'confirmed' && i.confirmDate) c += Number(i.confirmedAmount || 0);
  });
  state.sells.forEach(s => {
    if (s.id === excludeSellId || s.status !== 'confirmed') return;
    if (s.memberId === memberId && s.fund === fund) c -= Number(s.confirmedAmount || 0);
  });
  return round2(Math.max(0, c));
}

function fundOptionsFor(memberId, mode) {
  const set = new Set();
  const add = f => { if (f) set.add(String(f).trim()); };
  state.investments.forEach(i => { if (i.memberId === memberId) add(i.fund); });
  if (mode === 'sell') {
    state.sells.forEach(s => { if (s.memberId === memberId) add(s.fund); });
  } else {
    state.returns.forEach(r => { if (r.memberId === memberId) add(r.fund); });
  }
  const list = [...set].filter(Boolean);
  // 余额宝固定第一，其余按当前持仓降序，同持仓按名称
  list.sort((a, b) => {
    if (a === '余额宝') return -1;
    if (b === '余额宝') return 1;
    const ha = holdingCost(memberId, a), hb = holdingCost(memberId, b);
    if (hb !== ha) return hb - ha;
    return a.localeCompare(b, 'zh');
  });
  return list;
}

function refreshFundList(memberId, mode) {
  if (mode) fundFilterMode = mode;
  const list = memberId ? fundOptionsFor(memberId, fundFilterMode) : allFunds();
  $('#fundList').innerHTML = list.map(f => `<option value="${esc(f)}">`).join('');
}

/* 弹窗内：成员切换即时重填建议列表，并提示当前持仓成本 */
function bindFundFilter(mode) {
  fundFilterMode = mode;
  const sel = modalForm.querySelector('[name="memberId"]');
  const fundInput = modalForm.querySelector('[name="fund"]');
  const hint = modalForm.querySelector('[data-fund-hint]');
  const update = () => {
    const memberId = sel ? sel.value : '';
    refreshFundList(memberId, mode);
    if (hint) {
      const name = fundInput ? fundInput.value.trim() : '';
      if (!memberId || !name) {
        hint.textContent = '可直接输入新基金名称，或点 ＋ 加入常用列表';
      } else {
        const c = holdingCost(memberId, name);
        hint.textContent = `当前持仓成本 ¥${fmt(c)}` + (mode === 'sell' && c <= 0 ? ' · 持仓为 0，无法卖出' : '');
      }
    }
  };
  if (sel) sel.addEventListener('change', update);
  if (fundInput) fundInput.addEventListener('input', update);
  update();
}

function addFund(name) {
  name = String(name || '').trim();
  if (!name) return false;
  if (!Array.isArray(state.funds)) state.funds = [];
  if (!state.funds.includes(name)) {
    state.funds.push(name);
    apiInsertFund(name);
    return true;
  }
  return false;
}

function fundFieldHTML(data) {
  const d = data || {};
  return `<div class="field" data-field="fund">
    <label>基金名称</label>
    <div class="fund-row">
      <input type="text" name="fund" list="fundList" value="${esc(d.fund || '')}" placeholder="输入或选择基金" autocomplete="off">
      <button type="button" class="fund-add" title="把当前基金加入常用列表" aria-label="新增基金">＋</button>
    </div>
    <div class="hint" data-fund-hint>可直接输入新基金名称，或点 ＋ 加入常用列表</div>
    <div class="error"></div>
  </div>`;
}

/* ---- 批量录入：记住上次输入的成员与日期（sessionStorage，页签级） ---- */
const LAST_MEMBER_KEY = 'ledger.lastMemberId';      // 成员：投入/收益共用
const LAST_INVEST_DATE_KEY = 'ledger.lastInvestDate';
const LAST_RETURN_DATE_KEY = 'ledger.lastReturnDate';

function ssGet(key) {
  try { return sessionStorage.getItem(key) || ''; } catch (e) { return ''; }
}
function ssSet(key, val) {
  try { sessionStorage.setItem(key, val == null ? '' : String(val)); } catch (e) { /* 隐私模式静默 */ }
}

/* 上次保存的成员 id；若该成员已被删除则返回 null，表单自动回落到第一位成员 */
function lastMemberId() {
  const id = ssGet(LAST_MEMBER_KEY);
  return state.members.some(m => m.id === id) ? id : null;
}

/* ---- 投入记录表单 ---- */
/* 本笔的有效投入额（到账口径）：
   正常情况下等于「投入金额」；系统赠送基金时投入金额填 0，以「福利抵扣」额为准 */
function investBase(amount, deduction) {
  return round2(Math.max(Number(amount) || 0, Number(deduction) || 0));
}

function investFormHTML(data) {
  const d = data || {};
  return memberSelectHTML('memberId', d.memberId || (state.members[0] && state.members[0].id)) +
    fundFieldHTML(d) +
    `<div class="form-row">` +
    fieldHTML('investDate', '投入日期', `<input type="date" name="investDate" value="${esc(d.investDate || today())}" required>`) +
    fieldHTML('amount', '投入金额（元）', `<input type="number" name="amount" step="0.01" min="0" value="${d.amount != null ? d.amount : ''}" placeholder="0.00">`,
      { hint: '系统赠送的基金可填 0，只填福利抵扣' }) +
    `</div>` +
    `<div class="form-row">` +
    fieldHTML('deduction', '福利抵扣（元）', `<input type="number" name="deduction" step="0.01" min="0" value="${d.deduction != null ? d.deduction : 0}">`,
      { hint: '实付金额：<span id="paidPreview">--</span> 元（投入金额 − 福利抵扣，最低 0）' }) +
    (d.status === 'confirmed'
      ? fieldHTML('confirmDate', '确认日期', `<input type="date" name="confirmDate" value="${esc(d.confirmDate || today())}">`) +
        fieldHTML('fee', '手续费（元）', `<input type="number" name="fee" step="0.01" min="0" value="${d.fee != null ? d.fee : 0}">`,
          { hint: '确认金额：<span id="confirmedPreview">--</span> 元（到账金额 − 手续费）' })
      : '') +
    `</div>`;
}

function bindInvestPreview() {
  const amount = modalForm.querySelector('[name="amount"]');
  const deduction = modalForm.querySelector('[name="deduction"]');
  const fee = modalForm.querySelector('[name="fee"]');
  const upd = () => {
    const a = Number(amount.value) || 0, dd = Number(deduction.value) || 0;
    const pp = $('#paidPreview');
    if (pp) pp.textContent = fmt(round2(Math.max(0, a - dd)));
    if (fee) {
      const f = Number(fee.value) || 0;
      const cp = $('#confirmedPreview');
      if (cp) cp.textContent = fmt(round2(investBase(a, dd) - f));
    }
  };
  [amount, deduction, fee].forEach(el => el && el.addEventListener('input', upd));
  upd();
}

function readInvestForm() {
  const memberId = getFormValue('memberId');
  const fund = getFormValue('fund');
  const investDate = getFormValue('investDate');
  const amountRaw = getFormValue('amount');
  const deductionRaw = getFormValue('deduction');
  const amount = amountRaw === '' ? 0 : Number(amountRaw);
  const deduction = deductionRaw === '' ? 0 : Number(deductionRaw);

  let ok = true;
  if (!fund) { setFieldError('fund', '请填写基金名称'); ok = false; }
  if (!investDate) { setFieldError('investDate', '请选择投入日期'); ok = false; }
  if (!isFinite(amount) || amount < 0) { setFieldError('amount', '投入金额需 ≥ 0'); ok = false; }
  if (!isFinite(deduction) || deduction < 0) { setFieldError('deduction', '福利抵扣需 ≥ 0'); ok = false; }
  if (isFinite(amount) && isFinite(deduction) && amount === 0 && deduction === 0) {
    setFieldError('amount', '请至少填写投入金额或福利抵扣');
    ok = false;
  }
  if (isFinite(amount) && isFinite(deduction) && amount > 0 && deduction > amount) {
    setFieldError('deduction', '福利抵扣不能超过投入金额');
    ok = false;
  }
  if (!ok) return null;

  const base = investBase(amount, deduction);
  const rec = {
    memberId, fund, investDate,
    amount: round2(amount),
    deduction: round2(deduction),
    paid: round2(Math.max(0, amount - deduction)),
  };

  if (modalForm.querySelector('[name="fee"]')) {
    const fee = Number(getFormValue('fee') || 0);
    const confirmDate = getFormValue('confirmDate');
    if (!isFinite(fee) || fee < 0 || fee >= base) { setFieldError('fee', '手续费需 ≥ 0 且小于到账金额'); return null; }
    rec.status = 'confirmed';
    rec.fee = round2(fee);
    rec.confirmDate = confirmDate || investDate;
    rec.confirmedAmount = round2(base - fee);
  } else {
    rec.status = 'pending';
    rec.fee = null;
    rec.confirmDate = null;
    rec.confirmedAmount = null;
  }
  return rec;
}

function openAddInvest() {
  if (!state.members.length) { alert('请先到「成员与数据」添加成员'); return; }
  openModal('记一笔投入', investFormHTML({ memberId: lastMemberId(), investDate: ssGet(LAST_INVEST_DATE_KEY) }), async () => {
    clearFieldErrors();
    const rec = readInvestForm();
    if (!rec) return false;
    rec.id = uid();
    try {
      await apiInsert('investments', invToRow(rec));
      ssSet(LAST_MEMBER_KEY, rec.memberId);        // 保存成功才记住，取消/失败不覆盖
      ssSet(LAST_INVEST_DATE_KEY, rec.investDate);
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindInvestPreview();
  bindFundFilter('invest');
}

function openEditInvest(id) {
  const inv = state.investments.find(i => i.id === id);
  if (!inv) return;
  openModal('编辑投入记录', investFormHTML(inv), async () => {
    clearFieldErrors();
    const rec = readInvestForm();
    if (!rec) return false;
    const row = invToRow(rec);
    delete row.id;
    try {
      await apiUpdate('investments', id, row);
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindInvestPreview();
  bindFundFilter('invest');
}

/* ---- 确认买入 ---- */
function openConfirmInvest(id) {
  const inv = state.investments.find(i => i.id === id);
  if (!inv || inv.status !== 'pending') return;
  const base = investBase(inv.amount, inv.deduction);
  const amountTxt = Number(inv.amount) > 0
    ? `投入 ${fmt(inv.amount)} 元`
    : `系统赠送 ${fmt(inv.deduction)} 元`;
  const body = `
    <div class="field"><label>基金</label>
      <div class="hint">${esc(inv.fund)} · ${amountTxt} · 实付 ${fmt(inv.paid)} 元</div></div>
    <div class="form-row">` +
    fieldHTML('fee', '手续费（元）', `<input type="number" name="fee" step="0.01" min="0" value="0" required>`,
      { hint: '确认金额：<span id="confirmedPreview">--</span> 元（到账金额 − 手续费）' }) +
    fieldHTML('confirmDate', '确认日期', `<input type="date" name="confirmDate" value="${today()}" required>`) +
    `</div><hr class="divider">`;
  openModal('确认买入成功', body, async () => {
    clearFieldErrors();
    const fee = Number(getFormValue('fee'));
    const confirmDate = getFormValue('confirmDate');
    if (!isFinite(fee) || fee < 0 || fee >= base) { setFieldError('fee', '手续费需 ≥ 0 且小于到账金额'); return false; }
    if (!confirmDate) { setFieldError('confirmDate', '请选择确认日期'); return false; }
    try {
      await apiUpdate('investments', id, { status: 'confirmed', fee: round2(fee), confirm_date: confirmDate, confirmed_amount: round2(base - fee) });
      return true;
    } catch (e) { showSyncHint('确认失败：' + (e.message || '网络错误')); return false; }
  }, '确认');
  const fee = modalForm.querySelector('[name="fee"]');
  const upd = () => { const cp = $('#confirmedPreview'); if (cp) cp.textContent = fmt(round2(base - (Number(fee.value) || 0))); };
  fee.addEventListener('input', upd);
  upd();
}

/* ---- 收益记录表单 ---- */
function returnFormHTML(data) {
  const d = data || {};
  const type = d.type === 'dividend' ? 'dividend' : 'daily';
  return `<div class="form-row">` +
    fieldHTML('date', '日期', `<input type="date" name="date" value="${esc(d.date || today())}" required>`) +
    memberSelectHTML('memberId', d.memberId || (state.members[0] && state.members[0].id)) +
    `</div>` +
    fundFieldHTML(d) +
    `<div class="form-row">` +
    fieldHTML('type', '收益类型', `<select name="type">
      <option value="daily"${type === 'daily' ? ' selected' : ''}>每日收益</option>
      <option value="dividend"${type === 'dividend' ? ' selected' : ''}>分红</option>
    </select>`, { hint: '分红归属到对应基金，仅增加累计收益、不计入投入本金' }) +
    fieldHTML('amount', '收益金额（元）', `<input type="number" name="amount" step="0.01" value="${d.amount != null ? d.amount : ''}" placeholder="正数盈利，负数亏损，如 -0.16" required>`,
      { hint: '盈利为正（红），亏损为负（绿）' }) +
    `</div>`;
}

function readReturnForm() {
  const date = getFormValue('date');
  const memberId = getFormValue('memberId');
  const fund = getFormValue('fund');
  const type = getFormValue('type') === 'dividend' ? 'dividend' : 'daily';
  const amount = getFormValue('amount');
  let ok = true;
  if (!date) { setFieldError('date', '请选择日期'); ok = false; }
  if (!fund) { setFieldError('fund', '请填写基金名称'); ok = false; }
  if (amount === '' || !isFinite(Number(amount)) || Number(amount) === 0) {
    setFieldError('amount', '请填写非零金额（亏损请加负号）');
    ok = false;
  }
  if (!ok) return null;
  return { date, memberId, fund, type, amount: round2(Number(amount)) };
}

function openAddReturn() {
  if (!state.members.length) { alert('请先到「成员与数据」添加成员'); return; }
  openModal('记一笔收益', returnFormHTML({ memberId: lastMemberId(), date: ssGet(LAST_RETURN_DATE_KEY) }), async () => {
    clearFieldErrors();
    const rec = readReturnForm();
    if (!rec) return false;
    rec.id = uid();
    try {
      await apiInsert('returns', retToRow(rec));
      ssSet(LAST_MEMBER_KEY, rec.memberId);        // 保存成功才记住，取消/失败不覆盖
      ssSet(LAST_RETURN_DATE_KEY, rec.date);
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindFundFilter('return');
}

function openEditReturn(id) {
  const rec = state.returns.find(r => r.id === id);
  if (!rec) return;
  openModal('编辑收益记录', returnFormHTML(rec), async () => {
    clearFieldErrors();
    const v = readReturnForm();
    if (!v) return false;
    const row = retToRow(v);
    delete row.id;
    try {
      await apiUpdate('returns', id, row);
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindFundFilter('return');
}

/* ---- 卖出记录表单 ---- */
const LAST_SELL_DATE_KEY = 'ledger.lastSellDate';

function sellFormHTML(data) {
  const d = data || {};
  return memberSelectHTML('memberId', d.memberId || lastMemberId()) +
    fundFieldHTML(d) +
    `<div class="form-row">` +
    fieldHTML('date', '卖出日期', `<input type="date" name="date" value="${esc(d.date || today())}" required>`) +
    fieldHTML('fee', '手续费（元）', `<input type="number" name="fee" step="0.01" min="0" value="${d.fee != null ? d.fee : 0}">`, { hint: '手工填写，默认 0' }) +
    `</div>` +
    fieldHTML('confirmedAmount', '确认金额（元）', `<input type="number" name="confirmedAmount" step="0.01" min="0" value="${d.confirmedAmount != null ? d.confirmedAmount : ''}" placeholder="实际到账金额" required>`,
      { hint: '到账 <span id="netPreview">--</span> 元（确认金额 − 手续费）· 确认日期留空即待确认' }) +
    fieldHTML('confirmDate', '确认日期', `<input type="date" name="confirmDate" value="${esc(d.confirmDate || '')}">`,
      { hint: 'T+1 卖出确认日期；填了即计入持仓减少，留空为待确认' }) +
    `<hr class="divider">`;
}

function bindSellPreview() {
  const get = n => modalForm.querySelector(`[name="${n}"]`);
  const upd = () => {
    const ca = Number(get('confirmedAmount').value) || 0;
    const fee = Number(get('fee').value) || 0;
    const np = $('#netPreview'); if (np) np.textContent = fmt(round2(ca - fee));
  };
  ['fee', 'confirmedAmount'].forEach(n => {
    const el = get(n);
    if (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); }
  });
  upd();
}

function readSellForm() {
  const date = getFormValue('date');
  const memberId = getFormValue('memberId');
  const fund = getFormValue('fund');
  const confirmDate = getFormValue('confirmDate');
  const fee = Number(getFormValue('fee') || 0);
  const confirmedAmount = Number(getFormValue('confirmedAmount'));
  let ok = true;
  if (!date) { setFieldError('date', '请选择卖出日期'); ok = false; }
  if (!fund) { setFieldError('fund', '请填写基金名称'); ok = false; }
  if (!memberId) { setFieldError('memberId', '请选择成员'); ok = false; }
  if (!isFinite(confirmedAmount) || confirmedAmount <= 0) { setFieldError('confirmedAmount', '确认金额需 > 0'); ok = false; }
  if (!isFinite(fee) || fee < 0 || fee >= confirmedAmount) { setFieldError('fee', '手续费需 ≥ 0 且小于确认金额'); ok = false; }
  if (!ok) return null;
  return { date, memberId, fund, confirmDate, fee: round2(fee), confirmedAmount: round2(confirmedAmount) };
}

function openAddSell() {
  if (!sellsReady) { alert('卖出记录表尚未创建，请先在 Supabase SQL Editor 执行建表脚本'); return; }
  if (!state.members.length) { alert('请先到「成员与数据」添加成员'); return; }
  openModal('记一笔卖出', sellFormHTML({ memberId: lastMemberId(), date: ssGet(LAST_SELL_DATE_KEY) }), async () => {
    clearFieldErrors();
    const rec = readSellForm();
    if (!rec) return false;
    rec.id = uid();
    try {
      await apiInsert('sells', sellToRow(rec));
      ssSet(LAST_MEMBER_KEY, rec.memberId);
      ssSet(LAST_SELL_DATE_KEY, rec.date);
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindFundFilter('sell');
  bindSellPreview();
}

function openEditSell(id) {
  const rec = state.sells.find(s => s.id === id);
  if (!rec) return;
  openModal('编辑卖出记录', sellFormHTML(rec), async () => {
    clearFieldErrors();
    const v = readSellForm();
    if (!v) return false;
    const row = sellToRow(v);
    delete row.id;
    try { await apiUpdate('sells', id, row); return true; }
    catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
  bindFundFilter('sell');
  bindSellPreview();
}

/* ---- 成员表单 ---- */
function openAddMember() {
  openModal('添加成员', fieldHTML('name', '成员姓名', `<input type="text" name="name" placeholder="如：永恒君" required>`), async () => {
    clearFieldErrors();
    const name = getFormValue('name');
    if (!name) { setFieldError('name', '请填写姓名'); return false; }
    if (state.members.some(m => m.name === name)) { setFieldError('name', '该成员已存在'); return false; }
    try {
      await apiInsert('members', { id: uid(), name, color: MEMBER_COLORS[state.members.length % MEMBER_COLORS.length] });
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
}

function openEditMember(id) {
  const m = state.members.find(x => x.id === id);
  if (!m) return;
  openModal('编辑成员', fieldHTML('name', '成员姓名', `<input type="text" name="name" value="${esc(m.name)}" required>`), async () => {
    clearFieldErrors();
    const name = getFormValue('name');
    if (!name) { setFieldError('name', '请填写姓名'); return false; }
    if (state.members.some(x => x.name === name && x.id !== id)) { setFieldError('name', '该成员已存在'); return false; }
    try {
      await apiUpdate('members', id, { name });
      return true;
    } catch (e) { showSyncHint('保存失败：' + (e.message || '网络错误')); return false; }
  });
}

async function deleteMember(id) {
  const m = state.members.find(x => x.id === id);
  if (!m) return;
  const invN = state.investments.filter(i => i.memberId === id).length;
  const retN = state.returns.filter(r => r.memberId === id).length;
  const extra = (invN || retN) ? `\n该成员名下有 ${invN} 笔投入、${retN} 条收益记录，将一并删除。` : '';
  if (!confirm(`确定删除成员「${m.name}」？${extra}`)) return;
  try {
    await apiDelete('members', id); // FK 级联删除其投入与收益
    if (ui.filter === id) ui.filter = 'all';
    await refreshFromServer();
  } catch (e) { showSyncHint('删除失败：' + (e.message || '网络错误')); }
}

/* ================================================================
 * 事件绑定
 * ================================================================ */
overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
$('#modalClose').addEventListener('click', closeModal);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.hidden) closeModal(); });

modalForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (modalSubmit) {
    const ok = await modalSubmit();
    if (ok === false) return;
  }
  closeModal();
  await refreshFromServer();
});

modalForm.addEventListener('click', e => {
  if (e.target.closest('[data-modal-cancel]')) { closeModal(); return; }
  const add = e.target.closest('.fund-add');
  if (add) {
    const input = modalForm.querySelector('[name="fund"]');
    let name = input ? input.value.trim() : '';
    if (!name) name = (prompt('请输入新基金名称：') || '').trim();
    if (!name) return;
    addFund(name);
    if (input) input.value = name;
    const sel = modalForm.querySelector('[name="memberId"]');
    refreshFundList(sel ? sel.value : '', fundFilterMode);
    if (input) input.dispatchEvent(new Event('input', { bubbles: true }));
    if (input) input.focus();
  }
});

$('#btnAddInvest').addEventListener('click', openAddInvest);
$('#btnAddReturn').addEventListener('click', openAddReturn);
$('#btnAddSell').addEventListener('click', openAddSell);
$('#btnAddMember').addEventListener('click', openAddMember);

$('#memberFilter').addEventListener('change', e => {
  ui.filter = e.target.value;
  renderStats();
  renderCharts();
  renderMemberCards();
  renderInvestTable();
  renderReturnTable();
  renderSellTable();
  renderFundStatTable();
});

/* 收益记录：按单日筛选 */
$('#returnDateFilter').addEventListener('change', e => {
  ui.retDate = e.target.value;
  syncReturnFilterUI();
  renderReturnTable();
});

$('#btnClearReturnFilter').addEventListener('click', () => {
  ui.retDate = '';
  syncReturnFilterUI();
  renderReturnTable();
});

/* 标签页切换 */
$$('.tab').forEach(tab => tab.addEventListener('click', () => {
  ui.tab = tab.dataset.tab;
  $$('.tab').forEach(t => {
    const on = t === tab;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + ui.tab));
  if (chartDaily) chartDaily.resize();
  if (chartCum) chartCum.resize();
}));

/* 表格操作（事件委托） */
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.dataset.id;
  switch (btn.dataset.action) {
    case 'confirm-invest': openConfirmInvest(id); break;
    case 'edit-invest': openEditInvest(id); break;
    case 'del-invest': {
      const inv = state.investments.find(i => i.id === id);
      if (inv && confirm(`确定删除这笔投入记录（${memberById(inv.memberId).name} · ${inv.fund} · ${fmt(inv.amount)} 元）？`)) {
        apiDelete('investments', id).then(() => refreshFromServer()).catch(e => showSyncHint('删除失败：' + (e.message || '网络错误')));
      }
      break;
    }
    case 'edit-sell': openEditSell(id); break;
    case 'del-sell': {
      const s = state.sells.find(x => x.id === id);
      if (s && confirm(`确定删除这笔卖出记录（${memberById(s.memberId).name} · ${s.fund} · ${fmt(s.confirmedAmount)} 元）？`)) {
        apiDelete('sells', id).then(() => refreshFromServer()).catch(e => showSyncHint('删除失败：' + (e.message || '网络错误')));
      }
      break;
    }
    case 'edit-return': openEditReturn(id); break;
    case 'del-return': {
      const rec = state.returns.find(r => r.id === id);
      if (rec && confirm(`确定删除 ${rec.date} 的收益记录（${fmtSigned(rec.amount)} 元）？`)) {
        apiDelete('returns', id).then(() => refreshFromServer()).catch(e => showSyncHint('删除失败：' + (e.message || '网络错误')));
      }
      break;
    }
    case 'edit-member': openEditMember(id); break;
    case 'del-member': deleteMember(id); break;
  }
});

/* ---------------- 启动 ---------------- */
boot();
