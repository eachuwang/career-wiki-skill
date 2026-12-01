import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { temporalKey, type ResumeView, type ResumeViewItem } from '../resume/projection';
import type { ModuleInstance, WikiEntity } from '../types';
import { getPaperItemPaths } from './paperTargets';
import UiIcon from './UiIcon';

interface ModuleManagerProps {
  module: ModuleInstance;
  wikiEntities: WikiEntity[];
  view: ResumeView | null;
  previewRef: RefObject<HTMLDivElement>;
  onClose: () => void;
  onLocate: (path: string) => void;
  onEdit: (item: WikiEntity) => void;
  onToggleItemVisibility: (moduleId: string, itemId: string) => void;
}

function projectedItems(view: ResumeView | null, type: ModuleInstance['type']): ResumeViewItem[] {
  if (type === 'person') return view?.person ? [view.person] : [];
  const section = view?.sections.find((section) => section.module === type);
  return section?.items ?? section?.groups?.flatMap((group) => group.items) ?? [];
}

export default function ModuleManager({ module, wikiEntities, view, previewRef, onClose, onLocate, onEdit, onToggleItemVisibility }: ModuleManagerProps) {
  const items = wikiEntities.filter((item) => item.entity === module.type)
    .sort((a, b) => temporalKey(b.fields).localeCompare(temporalKey(a.fields)));
  const visibleItems = new Map(projectedItems(view, module.type).map((item) => [item.path, item]));
  const close = useRef<HTMLButtonElement>(null);
  const [paperPaths, setPaperPaths] = useState<ReadonlySet<string>>(() => new Set());
  useLayoutEffect(() => { close.current?.focus(); }, [module.id]);
  useLayoutEffect(() => { setPaperPaths(getPaperItemPaths(previewRef.current, module.type)); }, [previewRef, module.type, view]);

  return (
    <aside className="module-dialog document-inspector no-print" aria-label={'管理' + module.label}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}>
      <div className="module-dialog-head">
        <span className="module-dialog-icon"><UiIcon name={module.type} size={18} /></span>
        <h2 className="module-dialog-title">管理{module.label}</h2>
        <span className="module-dialog-count">{visibleItems.size} / {items.length} 条显示</span>
        <button type="button" ref={close} className="toolbar-button ghost module-dialog-close" onClick={onClose}>关闭</button>
      </div>
      <div className="module-item-list" aria-label={module.label + '条目列表'}>
        {items.map((item, index) => {
          const hidden = module.hiddenItemIds.includes(item.path);
          const projected = visibleItems.get(item.path);
          const fields = projected?.fields;
          const label = String(fields?.name || fields?.title || fields?.company || fields?.school || '条目 ' + (index + 1));
          return <div className={'module-item-option' + (hidden ? ' is-hidden' : '')} key={item.path}>
            {paperPaths.has(item.path) ? <button type="button" className="module-item-select" onClick={() => onLocate(item.path)} title="定位到预览">
              <span className="module-item-label">{label}</span>
            </button> : <>
              <span className="module-item-label">{label}</span>
              <button type="button" className="toolbar-button ghost" onClick={() => onEdit(item)} aria-label={'编辑' + label}>编辑</button>
            </>}
            {hidden && <span className="module-item-hidden-tag">已隐藏</span>}
            <button type="button" className="icon-button" onClick={() => onToggleItemVisibility(module.id, item.path)}
              title={hidden ? '恢复显示' : '从当前简历隐藏'} aria-label={(hidden ? '恢复' : '隐藏') + label}>
              <UiIcon name={hidden ? 'eye-off' : 'eye'} size={16} />
            </button>
          </div>;
        })}
        {items.length === 0 && <div className="module-item-empty">该模块暂无条目</div>}
      </div>
    </aside>
  );
}
