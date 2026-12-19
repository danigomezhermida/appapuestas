/**
 * Primitivas del sistema de diseño (docs/DISENO.md §1.5). Importa desde aquí:
 *   import { Panel, Stat, Badge, Segmented, Chip, Stepper, Switch, Tabs, NumberField, Sheet, toast } from "@/components/ui";
 */
export { cx } from "./cx";
export { Panel, Stat, COLOR_TONO, type PropsPanel, type PropsStat, type TonoDato } from "./Panel";
export { Badge, type PropsBadge, type VarianteBadge } from "./Badge";
export { Boton, BotonIcono, Kbd, claseBoton, type PropsBoton, type VarianteBoton, type TamanoBoton } from "./Boton";
export { Skeleton, SkeletonTexto, EmptyState, ErrorState } from "./Estados";
export { Segmented, type OpcionSegmented, type PropsSegmented } from "./Segmented";
export { Chip, CarrilChips, claseChip, type PropsChip, type PropsCarrilChips } from "./Chip";
export { Stepper, type PropsStepper } from "./Stepper";
export { Switch, Pista, type PropsSwitch } from "./Switch";
export { Tabs, type ItemTab, type PropsTabs } from "./Tabs";
export { Pestanas, type Pestana } from "./Pestanas";
export { NumberField, type PropsNumberField } from "./NumberField";
export { Sheet, type PropsSheet } from "./Sheet";
export { Toaster, toast, cerrarToast, type OpcionesToast, type AccionToast } from "./Toast";
export { Tooltip, type PropsTooltip } from "./Tooltip";
export {
  Avatar,
  CabeceraPagina,
  Escudo,
  colorEscudo,
  InsigniaOnce,
  InsigniaTitularidad,
  Tarjeta,
  type EstadoTitularidad,
} from "./basicos";
