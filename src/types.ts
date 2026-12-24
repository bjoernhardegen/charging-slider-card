export interface ChargingSliderCardConfig {
  type: string;
  title?: string;
  icon?: string;
  icon_color?: string;
  show_state?: boolean;
  hide_state_when_zero?: boolean;
  charging_time_color?: string;
  /** "inline" = slider next to title (default), "bottom" = slider below title with legend */
  layout?: 'inline' | 'bottom';
  entities: {
    min: string;
    ideal?: string;
    max: string;
    soc?: string;
    charging_time?: string;
    charging_power?: string;
    override_entity?: string;
  };
  /** Max charging power in watts used to scale animation speed (default: 11000) */
  charging_power_max?: number;
  /** Which handles to dim and disable when override_entity is active */
  override_ignore?: 'ideal' | 'min' | 'min_ideal';
  colors?: {
    min?: string;    // ui-color value e.g. "red", "blue", "primary"
    ideal?: string;
    max?: string;
    soc?: string;
    override?: string;
  };
  handle_icons?: Partial<Record<HandleKey, string>>;
}

export interface GridOptions {
  columns?: number | 'full';
  rows?: number | 'auto';
  min_columns?: number;
  min_rows?: number;
}

export interface EntityState {
  entity_id: string;
  state: string;
  attributes: {
    min?: number;
    max?: number;
    step?: number;
    unit_of_measurement?: string;
    friendly_name?: string;
  };
}

export interface Hass {
  language: string;
  localize(key: string, values?: Record<string, string>): string;
  states: Record<string, EntityState>;
  formatEntityState?(entity: EntityState, state?: string): string;
  callService(
    domain: string,
    service: string,
    serviceData: Record<string, unknown>
  ): Promise<void>;
}

export type HandleKey = 'min' | 'ideal' | 'max';

export interface HandleDef {
  key: HandleKey;
  entityId: string;
  entityMin: number;
  entityMax: number;
  step: number;
  label: string;
  unit: string;
}
