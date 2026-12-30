import { api, bindLoginDialog, getAccessToken, setDashboardVisible, showLogin } from '../shared/api.js';
import { $, toast } from '../shared/dom.js';
import { state } from '../shared/state.js';

import { initItemsView, refreshItems } from './modules/items/items.view.js';
import { initItemForm, openItemForm } from './modules/items/items.form.js';
import { initMoveModal, openMoveModal } from './modules/movements/movements.modal.js';
import { initHistoryView, loadHistory } from './modules/movements/history.view.js';
import { initManageView, loadManage } from './modules/manage/manage.view.js';
import { initChartsView, loadCharts } from './modules/charts/charts.view.js';
import { initAccountView, renderAccountSummary } from './modules/account/account.view.js';
import { fillOwnerFilter, initAdminView, loadUsers } from './modules/admin/admin.view.js';

function showTab(tab) {
  state.tab = tab;
  $('#view-items').hidden = tab !== 'items';
  $('#view-charts').hidden = tab !== 'charts';
  $('#view-history').hidden = tab !== 'history';
  $('#view-manage').hidden = tab !== 'manage';
  $('#view-users').hidden = tab !== 'users';
  $('#add-btn').hidden = tab !== 'items';
  $('#tab-items').setAttribute('aria-pressed', String(tab === 'items'));
  $('#tab-charts').setAttribute('aria-pressed', String(tab === 'charts'));
  $('#tab-history').setAttribute('aria-pressed', String(tab === 'history'));
  $('#tab-manage').setAttribute('aria-pressed', String(tab === 'manage'));
  $('#tab-users').setAttribute('aria-pressed', String(tab === 'users'));

  if (tab === 'items') {
    $('#owner-filter').value = state.owner || '';
    refreshItems();
  } else if (tab === 'charts') {
    loadCharts();
  } else if (tab === 'history') {
    loadHistory();
  } else if (tab === 'manage') {
    loadManage();
  } else {
    loadUsers();
  }
}

function bindTabs() {
  $('#tab-items').addEventListener('click', () => showTab('items'));
  $('#tab-charts').addEventListener('click', () => showTab('charts'));
  $('#tab-history').addEventListener('click', () => showTab('history'));
  $('#tab-manage').addEventListener('click', () => showTab('manage'));
  $('#tab-users').addEventListener('click', () => showTab('users'));
}

async function init() {
  bindLoginDialog();
  bindTabs();
  initItemsView({ openForm: openItemForm });
  initItemForm({
    onGoManage: () => showTab('manage'),
    onOpenMove: (item) => openMoveModal(item),
    onViewHistory: () => showTab('history')
  });
  initMoveModal();
  initHistoryView();
  initManageView();
  initChartsView();
  initAccountView();
  initAdminView({ viewUserItems: () => showTab('items') });

  const token = await getAccessToken();
  if (!token) return showLogin();
  try {
    state.me = await api('/auth/me');
    if (!state.me) return;
    setDashboardVisible(true);
    $('#tab-users').hidden = state.me.role !== 'admin';
    renderAccountSummary(state.me);
    if (state.me.role === 'admin') {
      state.users = await api('/admin/users');
      fillOwnerFilter();
    }
  } catch (e) {
    return toast(e.message);
  }
  showTab('items');
}

init();
