import { useId, useRef, useState } from 'react';
import { MODULE_LIBRARY } from '../types';
import type { EntityType, ModuleDef, ModuleInstance, WikiEntity } from '../types';
import UiIcon from './UiIcon';

interface ModuleSettingsProps {
  modules: ModuleInstance[];
  wikiEntities: WikiEntity[];
  onApplyModules: (types: EntityType[]) => boolean | Promise<boolean>;
  onOpenModule: (moduleId: string, trigger: HTMLButtonElement) => void;
}

function DisplayedModuleRow({
  module,
  count,
  onOpenModule,
  onHide,
}: {
  module: ModuleInstance;
  count: number;
  onOpenModule: (moduleId: string) => void;
  onHide: () => void;
}) {
  return (
    <div className="module-card">
      <button
        type="button"
        className="module-card-main"
        onClick={() => onOpenModule(module.id)}
        title={'管理' + module.label}
        aria-label={'管理' + module.label + '条目'}
      >
        <span className="module-card-icon">
          <UiIcon name={module.type} size={16} />
        </span>
        <span className="module-card-label">{module.label}</span>
        {count > 0 && (
          <span className="module-card-count">{count}</span>
        )}
      </button>
      <button
        type="button"
        className="icon-button"
        data-visibility-toggle
        onClick={onHide}
        title="移入已隐藏"
        aria-label={'隐藏' + module.label + '模块'}
      >
        <UiIcon name="minus" size={17} />
      </button>
    </div>
  );
}

/** 已隐藏模块行:+ 移入已显示 */
function HiddenModuleRow({
  def,
  onShow,
}: {
  def: ModuleDef;
  onShow: () => void;
}) {
  return (
    <div className="module-hidden-row">
      <span className="module-card-icon">
        <UiIcon name={def.type} size={16} />
      </span>
      <span className="module-hidden-label" title={def.description}>
        {def.label}
      </span>
      <button
        type="button"
        className="icon-button"
        data-visibility-toggle
        onClick={onShow}
        title="移入已显示"
        aria-label={'显示' + def.label + '模块'}
      >
        <UiIcon name="plus" size={17} />
      </button>
    </div>
  );
}

export default function ModuleSettings({
  modules,
  wikiEntities,
  onApplyModules,
  onOpenModule,
}: ModuleSettingsProps) {
  const [open, setOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());

  const closePanel = () => {
    if (applyingRef.current) return;
    setOpen(false);
    triggerRef.current?.focus();
  };

  const hiddenDefs = MODULE_LIBRARY.filter(
    (def) => !modules.some((m) => m.type === def.type),
  );

  /** 变更模块集合后,把目标模块滚入视野(跨区域移动) */
  const scrollToRow = (type: EntityType) => {
    setTimeout(() => {
      const row = rowRefs.current.get(type);
      row?.querySelector<HTMLButtonElement>('[data-visibility-toggle]')?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    }, 80);
  };

  const handleShow = (type: EntityType) => {
    if (applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    const next = [...modules.map((m) => m.type), type];
    void Promise.resolve(onApplyModules(next))
      .then((ok) => {
        if (ok) scrollToRow(type);
      })
      .finally(() => {
        applyingRef.current = false;
        setApplying(false);
      });
  };

  const handleHide = (type: EntityType) => {
    if (applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    const next = modules
      .filter((m) => m.type !== type)
      .map((m) => m.type);
    void Promise.resolve(onApplyModules(next))
      .then((ok) => {
        if (ok) scrollToRow(type);
      })
      .finally(() => {
        applyingRef.current = false;
        setApplying(false);
      });
  };

  return (
    <div className="module-settings" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation();
        closePanel();
      }
    }}>
      <button
        type="button"
        ref={triggerRef}
        className="toolbar-button ghost module-settings-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <UiIcon name="settings" size={16} />
        模块设置
      </button>

      <div id={panelId} hidden={!open} aria-busy={applying}>
        {open && (
          <div className="module-settings-panel">
            <div className="module-settings-section-title">
              已显示
            </div>
            <div className="module-settings-list" aria-label="已显示模块">
              {modules.length === 0 ? (
                <div className="module-settings-empty">
                  暂无显示的模块,点击下方 + 号添加
                </div>
              ) : (
                <>
                  {modules.map((m) => (
                    <div
                      key={m.id}
                      ref={(el) => {
                        rowRefs.current.set(m.type, el);
                      }}
                    >
                      <DisplayedModuleRow
                        module={m}
                        count={wikiEntities.filter((e) => e.entity === m.type).length}
                        onOpenModule={(moduleId) => {
                          closePanel();
                          if (triggerRef.current) onOpenModule(moduleId, triggerRef.current);
                        }}
                        onHide={() => handleHide(m.type)}
                      />
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="module-settings-divider" />
            <div className="module-settings-section-title">
              已隐藏
            </div>
            <div className="module-settings-hidden-list" aria-label="已隐藏模块">
              {hiddenDefs.length === 0 ? (
                <div className="module-settings-empty">全部模块已显示</div>
              ) : (
                hiddenDefs.map((def) => (
                  <div
                    key={def.type}
                    ref={(el) => {
                      rowRefs.current.set(def.type, el);
                    }}
                  >
                    <HiddenModuleRow
                      def={def}
                      onShow={() => handleShow(def.type)}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
