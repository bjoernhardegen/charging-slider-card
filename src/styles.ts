import { css } from 'lit';

export const cardStyles = css`
  :host {
    display: block;
    height: 100%;
  }

  ha-card {
    height: 100%;
    min-height: 56px;
    overflow: visible;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  /* ================================================================
     INLINE layout — slider to the right of the title
     ================================================================ */

  ha-card.layout-inline .card-content {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0 12px;
    padding: 0 16px;
    box-sizing: border-box;
  }

  ha-card.has-bottom-line .card-content {
    padding-top: 6px;
  }

  ha-card.layout-inline .csc-header-row {
    flex: 0 0 50%;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .csc-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  ha-card.layout-inline .csc-info {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
  }

  ha-card.layout-inline .csc-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ha-font-size-m, 14px);
    font-weight: 500;
    color: var(--primary-text-color);
  }

  .csc-secondary-info {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  ha-card.layout-bottom .csc-secondary-info {
    flex-direction: row;
    align-items: baseline;
    gap: 6px;
  }

  .csc-state {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--primary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .csc-charging-time {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--primary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  ha-card.layout-inline .csc-charging-time {
    flex: 0 0 100%;
    padding-left: 36px;
    padding-bottom: 8px;
  }

  .csc-notice {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--error-color, #db4437);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  ha-card.layout-inline .card-content > .csc-notice {
    flex: 0 0 100%;
    padding-bottom: 8px;
  }

  ha-card.layout-inline .csc-slider-wrap {
    flex: 1 1 0;
    min-width: 0;
    padding: 6px 0;
  }

  /* ================================================================
     FULL layout — slider below the title with legend
     ================================================================ */

  ha-card.layout-bottom .card-content {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 16px 4px;
  }

  ha-card.layout-bottom .csc-header-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  ha-card.layout-bottom .csc-title {
    font-size: var(--ha-font-size-m, 14px);
    font-weight: 500;
    color: var(--primary-text-color);
  }

  /* ================================================================
     TRACK
     ================================================================ */

  .csc-track-container {
    position: relative;
    width: 100%;
    height: 28px;
    display: flex;
    align-items: center;
    overflow: visible;
  }

  .csc-track {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    height: 6px;
    border-radius: 999px;
    background: var(--secondary-background-color);
    overflow: visible;
  }

  .csc-soc {
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    border-radius: 999px;
    background: var(--csc-soc-color, var(--primary-color));
    opacity: 0.5;
    pointer-events: none;
    z-index: 0;
    overflow: hidden;
  }

  .csc-soc::after {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 50%;
    height: 100%;
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgba(255, 255, 255, 0.45) 50%,
      transparent 100%
    );
    transform: translateX(-200%);
  }

  .csc-soc.is-charging::after {
    animation: csc-shimmer var(--csc-charging-speed, 2s) linear infinite;
  }

  @keyframes csc-shimmer {
    from { transform: translateX(-200%); }
    to   { transform: translateX(400%); }
  }

  .csc-fill {
    position: absolute;
    top: 0;
    height: 100%;
    border-radius: 999px;
    background: var(--primary-color);
    opacity: 0.35;
    pointer-events: none;
  }

  /* ================================================================
     HANDLES
     ================================================================ */

  .csc-handle {
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 24px;
    height: 24px;
    cursor: grab;
    z-index: 2;
    touch-action: none;
    outline: none;
  }

  /* Extended 44×44 touch target (WCAG) */
  .csc-handle::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 44px;
    height: 44px;
  }

  .csc-handle:active {
    cursor: grabbing;
  }

  .csc-handle-inner {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: var(--card-background-color, #fff);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    border: 2.5px solid transparent;
    box-sizing: border-box;
    transition: box-shadow 150ms ease, transform 150ms ease;
    pointer-events: none;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .csc-handle-inner ha-icon {
    --mdc-icon-size: 16px;
    width: 16px;
    height: 16px;
    display: flex;
    color: currentColor;
    pointer-events: none;
  }

  .csc-handle:focus-visible .csc-handle-inner {
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35), 0 0 0 3px var(--primary-color);
  }

  /* Custom color via --csc-handle-color, falls back to HA theme color */
  .csc-handle[data-handle='min'] .csc-handle-inner {
    border-color: var(--csc-handle-color, var(--info-color, #4fc3f7));
    color: var(--csc-handle-color, var(--info-color, #4fc3f7));
  }

  .csc-handle[data-handle='ideal'] .csc-handle-inner {
    border-color: var(--csc-handle-color, var(--success-color, #4caf50));
    color: var(--csc-handle-color, var(--success-color, #4caf50));
  }

  .csc-handle[data-handle='max'] .csc-handle-inner {
    border-color: var(--csc-handle-color, var(--warning-color, #ff9800));
    color: var(--csc-handle-color, var(--warning-color, #ff9800));
  }

  .csc-icon {
    --mdc-icon-size: 24px;
    color: #44739e;
    flex-shrink: 0;
  }

  .csc-handle.is-dragging {
    z-index: 3;
    cursor: grabbing;
  }

  .csc-handle.is-dragging .csc-handle-inner {
    transform: scale(1.25);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  }

  /* ================================================================
     TOOLTIP — only visible while dragging
     ================================================================ */

  .csc-tooltip {
    position: absolute;
    bottom: calc(100% + 10px);
    left: 50%;
    transform: translateX(-50%);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font-size: var(--ha-font-size-s, 12px);
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 6px;
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.2);
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transition: opacity 120ms ease;
    z-index: 10;
  }

  .csc-tooltip::after {
    content: '';
    position: absolute;
    top: 100%;
    left: 50%;
    transform: translateX(-50%);
    border: 5px solid transparent;
    border-top-color: var(--card-background-color, #fff);
  }

  .csc-handle.is-dragging .csc-tooltip {
    opacity: 1;
  }

  /* ================================================================
     LEGEND — only shown in full layout
     ================================================================ */

  .csc-legend {
    position: relative;
    height: 18px;
  }

  ha-card.layout-inline .csc-legend {
    display: none;
  }

  .csc-legend-item {
    position: absolute;
    transform: translateX(-50%);
    font-size: 11px;
    white-space: nowrap;
    color: var(--secondary-text-color);
  }

  .csc-legend-item[data-handle='min'] {
    color: var(--info-color, #4fc3f7);
  }

  .csc-legend-item[data-handle='ideal'] {
    color: var(--success-color, #4caf50);
  }

  .csc-legend-item[data-handle='max'] {
    color: var(--warning-color, #ff9800);
  }

  /* ================================================================
     OVERRIDE TOGGLE — icon button in header
     ================================================================ */

  .csc-override-toggle {
    background: none;
    border: none;
    padding: 4px;
    border-radius: 50%;
    cursor: pointer;
    color: var(--secondary-text-color);
    opacity: 0.5;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    margin-left: auto;
    --mdc-icon-size: 20px;
    transition: opacity 150ms ease, background 150ms ease;
  }

  .csc-override-toggle:hover:not([disabled]) {
    background: var(--secondary-background-color);
    opacity: 1;
  }

  .csc-override-toggle.is-active {
    color: var(--csc-override-color, var(--warning-color, #ff9800));
    opacity: 1;
  }

  .csc-override-toggle[disabled] {
    cursor: default;
  }

  /* ================================================================
     OVERRIDDEN HANDLES — dimmed when override is active
     ================================================================ */

  .csc-handle.is-overridden {
    opacity: 0.3;
    pointer-events: none;
  }

  .csc-legend-item.is-overridden {
    opacity: 0.3;
  }
`;
