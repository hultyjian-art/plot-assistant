/**
 * 设置面板入口：建挂载点、挂 Vue 组件、把样式搬到酒馆页面上。
 * 面板组件本身不碰酒馆，只负责显示与编辑。
 */
import { createApp } from 'vue';
import { createScriptIdDiv } from '@util/script';
import { INSTANCE_ATTR, MODAL_HOST_ID, TOAST_URGENT_MS } from '../constants';
import { pageQuery, pageToastr } from '../tavern';
import { loadSettings, saveSettings } from '../settings';
import { logInfo } from '../logger';
import { MSG, TAG } from '../copy';
import SettingsPanel from './SettingsPanel.vue';
import type { RerushContext, RerushSettings } from '../types';

export function showPrefsPanel(ctx: RerushContext): void {
  const p$ = pageQuery();
  const $existing = p$('#' + MODAL_HOST_ID);
  if ($existing.length > 0) {
    // 自己这个实例的面板已经开着：不重建，但也不能一声不响地 return。
    // 之前就是直接 return，面板一旦被别的浮层压住、或者挂载点被页面脚本挪走，
    // 用户点按钮看不到任何变化，只会认定"打不开设置"。
    if ($existing.attr(INSTANCE_ATTR) === ctx.state.instanceId) {
      $existing.appendTo(p$('body'));
      $existing[0]?.style.setProperty('all', 'unset', 'important');
      logInfo(TAG.mount, MSG.panelRaised);
      return;
    }
    // 别的实例（或上一版脚本）留下的挂载点：删掉再挂，否则它会把新面板一直挡在外面
    $existing.remove();
    logInfo(TAG.mount, MSG.panelStaleRemoved);
  }

  loadSettings(ctx);

  const $host = createScriptIdDiv().attr('id', MODAL_HOST_ID).appendTo('body');
  $host.attr(INSTANCE_ATTR, ctx.state.instanceId);
  const host = $host[0];
  // 挂载点自身先复位；Shadow DOM 只封面板内部，host 仍在酒馆页面里，这条不能省。
  host?.style.setProperty('all', 'unset', 'important');
  if (!host) return;

  // ── Shadow DOM 硬隔离（第138次）────────────────────────────────────────
  const shadow = host.attachShadow({ mode: 'open' });
  const doc = shadow.ownerDocument;
  const styleText = Array.from(document.querySelectorAll('head > style'))
    .map(style => style.textContent ?? '')
    .join('\n');
  const styleEl = doc.createElement('style');
  styleEl.textContent = styleText;
  shadow.appendChild(styleEl);
  const mountPoint = doc.createElement('div');
  shadow.appendChild(mountPoint);

  let destroyStyles = (): void => {};
  let alreadyClosed = false;

  const close = (): void => {
    if (alreadyClosed) return;
    alreadyClosed = true;
    app.unmount();
    $host.remove();
    destroyStyles();
  };

  const app = createApp(SettingsPanel, {
    settings: ctx.settings,
    // 面板里「预览这次会发什么」要真去取一遍世界书/表格，必须拿着同一个 ctx
    ctx,
    onSave: (settings: RerushSettings, done?: (ok: boolean) => void) => {
      // saveSettings 写完会回读核对：酒馆变量写入失败时它不抛错、也不给回执，
      // 只能靠回读判断。失败要如实告诉用户，并且让面板把「未保存」标记留着。
      const saved = saveSettings(ctx, settings);
      if (!saved) {
        pageToastr()?.error(MSG.settingsSaveFailed, '', { timeOut: TOAST_URGENT_MS });
        done?.(false);
        return;
      }
      ctx.onSettingsSaved?.();
      // 存完要当场告诉人一声：面板底部的按钮没有任何回执，用户会以为没点上。
      pageToastr()?.success(MSG.settingsSaved);
      done?.(true);
    },
    onClose: close,
  });

  app.mount(mountPoint);
  destroyStyles = () => styleEl.remove();
}
