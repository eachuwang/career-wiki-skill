import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ResumeEditingWorkspaceSnapshot } from '../resume/editingWorkspace';
import { getOrderedEntityFieldEntries } from '../resume/fields';
import type { ModuleInstance, PrivacyConfig, ResumePolishField, WikiEntity } from '../types';
import FieldEditor, { getFieldLabel } from './FieldEditor';
import type { PaperField } from './paperTargets';

export interface FieldTarget extends Omit<PaperField, 'field'> {
  moduleId: string;
  field?: string;
}

const MASKS: Readonly<Partial<Record<string, keyof PrivacyConfig>>> = {
  name: 'mask_name', phone: 'mask_phone', email: 'mask_email', salary: 'mask_salary',
  company: 'mask_company', github: 'mask_github',
};

function omittedFields(state: ResumeEditingWorkspaceSnapshot, module: ModuleInstance) {
  return new Set(state.draft?.hide?.filter((entry) => entry.module === module.type).flatMap((entry) => entry.fields || []));
}

export function getInitialWideField(state: ResumeEditingWorkspaceSnapshot, module: ModuleInstance, item: WikiEntity): string | undefined {
  if (module.type === 'summary') return 'content';
  const values = { ...item.fields, ...module.overrides[item.path] };
  const omitted = omittedFields(state, module);
  const fields = getOrderedEntityFieldEntries(module.type, values).map(([name]) => name).filter((name) => !omitted.has(name));
  return fields.find((name) => {
    const mask = MASKS[name];
    return !mask || !state.privacy[mask];
  }) ?? fields[0];
}

interface ResumeFieldEditingProps {
  mode: 'quick' | 'wide';
  anchor?: DOMRectReadOnly;
  target: FieldTarget;
  module: ModuleInstance;
  item: WikiEntity;
  state: ResumeEditingWorkspaceSnapshot;
  onClose: () => void;
  onExpand: () => void;
  onOverride: (moduleId: string, itemPath: string, field: string, value: unknown) => void;
  onRestore: (moduleId: string, itemPath: string, field: string) => void;
  onRegenerate: (path: string, field: ResumePolishField) => void;
}

export default function ResumeFieldEditing({
  mode, anchor, target, module, item, state, onClose, onExpand, onOverride, onRestore, onRegenerate,
}: ResumeFieldEditingProps) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const overrides = module.overrides[item.path] || {};
  const values = { ...item.fields, ...overrides };
  const omitted = omittedFields(state, module);
  const names = (mode === 'quick' || module.type === 'summary'
    ? target.field ? [target.field] : []
    : getOrderedEntityFieldEntries(module.type, values).map(([name]) => name)
  ).filter((name) => !omitted.has(name));
  const quick = mode === 'quick';

  useLayoutEffect(() => {
    const element = panel.current;
    if (!quick || !element || !anchor) return;
    // Use the activation snapshot; edits/pagination never move the popup.
    const place = () => {
      const margin = 8;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      // Keep at least the button row reachable when a virtual keyboard reduces the visual viewport.
      element.style.setProperty('--quick-width-limit', Math.max(0, width - 2 * margin) + 'px');
      element.style.setProperty('--quick-height-limit', Math.max(0, height - 2 * margin) + 'px');
      const { width: panelWidth, height: panelHeight } = element.getBoundingClientRect();
      const minX = left + margin;
      const minY = top + margin;
      const maxY = top + height - panelHeight - margin;
      const below = anchor.bottom + margin;
      const above = anchor.top - margin - panelHeight;
      const y = below <= maxY || above < minY ? below : above;
      element.style.setProperty('--quick-x', Math.max(minX, Math.min(anchor.left, left + width - panelWidth - margin)) + 'px');
      element.style.top = Math.max(minY, Math.min(y, maxY)) + 'px';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    window.addEventListener('resize', place);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [quick, anchor]);

  const mask = target.field && MASKS[target.field];
  const editable = target.field && names.includes(target.field) && !(mask && state.privacy[mask]);
  useLayoutEffect(() => {
    const input = editable ? document.getElementById(id + '-' + target.field) : null;
    (input ?? closeButton.current)?.focus({ preventScroll: quick });
  }, [editable, id, quick, target.field]);

  const title = quick ? '就近编辑' : '宽编辑';
  const content = (
    <section ref={panel} className={(quick ? 'quick-field-edit' : 'wide-field-edit') + ' no-print'}
      role={quick ? 'dialog' : undefined} aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        onClose();
      }}>
      <header className="field-edit-head">
        <h2>{title}</h2>
        <div className="field-edit-buttons">
          {quick && <button type="button" className="toolbar-button" onClick={onExpand}>展开编辑</button>}
          <button type="button" className="toolbar-button" ref={closeButton} onClick={onClose}>{quick ? '完成' : '返回预览'}</button>
        </div>
      </header>
      <div className="field-edit-body">
        {names.length === 0 && <p>该条目暂无可编辑字段。</p>}
        {names.map((name) => {
          const privacyKey = MASKS[name];
          if (privacyKey && state.privacy[privacyKey]) {
            return name === target.field ? <p key={name}>{getFieldLabel(name)}已脱敏。关闭相应隐私开关后可编辑。</p> : null;
          }
          return <FieldEditor key={name} field={name} value={values[name]} moduleId={module.id} itemPath={item.path}
            inputId={id + '-' + name} onOverride={onOverride} onRestore={onRestore}
            isOverridden={Object.prototype.hasOwnProperty.call(overrides, name)} polish={state.polishEnabled ? state.polish : undefined}
            polishSelectedFields={state.selectedPolishFields} polishGeneratingKey={state.polishGeneratingKey} onRegeneratePolish={onRegenerate} />;
        })}
      </div>
    </section>
  );
  return quick ? createPortal(content, document.body) : content;
}
