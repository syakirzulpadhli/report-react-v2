import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { GripVertical, Maximize2, Plus, Trash2, X } from "lucide-react";
import {
 ResponsiveContainer,
 BarChart,
 Bar,
 LineChart,
 Line,
 ComposedChart,
 Rectangle,
 XAxis,
 YAxis,
 Tooltip,
 CartesianGrid,
 Legend,
} from "recharts";
import type { TooltipProps } from "recharts";
import {
 DndContext,
 DragEndEvent,
 DragOverlay,
 DragStartEvent,
 PointerSensor,
 useSensor,
 useSensors,
 closestCenter,
 useDroppable,
} from "@dnd-kit/core";
import {
 SortableContext,
 useSortable,
 arrayMove,
 verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useReportTypeMutations, useReportTypesQuery } from "../data/reportQueries";
import Badge from "../components/Badge";
import {
 ChartConfig,
 ColumnDef,
 ColumnType,
 HeaderGroup,
 ReportDefinition,
 ReportRow,
 ReportType,
 YearlyChartConfig,
} from "../types";
import {
 buildColumnLabelMap,
 computePercentValue,
 computeRowSum,
 createId,
 getFlattenedColumns,
 isPercentColumn,
 nowIso,
 normalizeDefinition,
 sanitizePercentReferences,
} from "../utils";
import TableHeader from "../components/TableHeader";

const columnTypeLabels: Record<Exclude<ColumnType, "percent">, string> = {
 text: "Text",
 number: "Number",
 date: "Date",
 notes: "Notes",
};

const getColumnTypeLabel = (column: ColumnDef) =>
 isPercentColumn(column)
  ? "Percent"
  : columnTypeLabels[column.type as Exclude<ColumnType, "percent">];

const formatOutlineLabel = (label: string) =>
 label.replace(/\s*column\s*$/i, "").trim() || label;

const getDefaultCalcSources = (column: ColumnDef, columns: ColumnDef[]) => {
 return columns
  .filter((item) => {
   const sameGroup =
    (item.groupId ?? "ungrouped") === (column.groupId ?? "ungrouped");
   return (
    sameGroup &&
    item.id !== column.id &&
    item.type === "number" &&
    !item.calculation &&
    !isPercentColumn(item)
   );
  })
  .map((item) => item.id);
};

const getCalcCandidates = (column: ColumnDef, columns: ColumnDef[]) =>
 columns.filter((item) => {
  const sameGroup =
   (item.groupId ?? "ungrouped") === (column.groupId ?? "ungrouped");
  return (
   sameGroup &&
   item.id !== column.id &&
   item.type === "number" &&
   !item.calculation &&
   !isPercentColumn(item)
  );
 });

const getNumericValue = (row: Record<string, string | number>, key: string) => {
 const raw = row[key];
 const num = typeof raw === "number" ? raw : Number(raw);
 return Number.isFinite(num) ? num : 0;
};

const isZeroish = (value: number) => Math.abs(value) < 1e-9;



const createStarterDefinition = (): ReportDefinition => {
 return {
  groups: [],
  standaloneColumns: [
   {
    id: createId(),
    label: "Category",
    type: "text",
    required: false,
    aggregatable: false,
   },
   {
    id: createId(),
    label: "Amount",
    type: "number",
    required: false,
    aggregatable: true,
    chartable: true,
   },
  ],
 };
};


const getInitialSelection = (definition: ReportDefinition) => {
 const columns = getFlattenedColumns(definition);
 if (columns[0]) {
  return { kind: "column" as const, id: columns[0].id };
 }
 if (definition.groups[0]) {
  return { kind: "group" as const, id: definition.groups[0].id };
 }
 return { kind: "column" as const, id: "" };
};

const STANDALONE_CONTAINER_ID = "ungrouped";

const getContainerColumns = (definition: ReportDefinition, containerId: string) => {
 if (containerId === STANDALONE_CONTAINER_ID) {
  return definition.standaloneColumns;
 }
 return definition.groups.find((group) => group.id === containerId)?.columns ?? [];
};

const setContainerColumns = (
 definition: ReportDefinition,
 containerId: string,
 columns: ColumnDef[],
) => {
 if (containerId === STANDALONE_CONTAINER_ID) {
  return {
   ...definition,
   standaloneColumns: columns.map((column) => ({ ...column, groupId: undefined })),
  };
 }
 return {
  ...definition,
  groups: definition.groups.map((group) =>
   group.id === containerId
    ? {
       ...group,
       columns: columns.map((column) => ({ ...column, groupId: group.id })),
      }
    : group,
  ),
 };
};

const getColumnContainerId = (column: ColumnDef) =>
 column.groupId ?? STANDALONE_CONTAINER_ID;

const findColumnContainerId = (
 definition: ReportDefinition,
 columnId: string,
) => {
 if (definition.standaloneColumns.some((column) => column.id === columnId)) {
  return STANDALONE_CONTAINER_ID;
 }
 const group = definition.groups.find((item) =>
  item.columns.some((column) => column.id === columnId),
 );
 return group?.id ?? null;
};

const sanitizeCalculations = (definition: ReportDefinition) => {
  const sanitizeColumn = (column: ColumnDef, containerId: string) => {
   if (!column.calculation) return column;
   const candidates = getContainerColumns(definition, containerId)
    .filter(
     (item) =>
      item.type === "number" &&
      item.id !== column.id &&
      !item.calculation &&
      !isPercentColumn(item),
    )
    .map((item) => item.id);
   const nextSources = column.calculation.sourceColumnIds.filter((id) =>
    candidates.includes(id),
   );
   if (nextSources.length === 0) {
    return { ...column, calculation: undefined };
   }
   if (nextSources.length === column.calculation.sourceColumnIds.length) {
    return column;
   }
   return {
    ...column,
    calculation: { ...column.calculation, sourceColumnIds: nextSources },
   };
  };
  const sanitized: ReportDefinition = {
   ...definition,
   standaloneColumns: definition.standaloneColumns.map((column) =>
    sanitizeColumn(column, STANDALONE_CONTAINER_ID),
   ),
   groups: definition.groups.map((group) => ({
    ...group,
    columns: group.columns.map((column) =>
     sanitizeColumn(column, group.id),
    ),
   })),
  };
  return sanitizePercentReferences(sanitized);
};

type DragData =
 | { type: "group"; id: string }
 | { type: "column"; id: string; containerId: string }
 | { type: "container"; id: string };

const SortableOutlineItem = ({
 id,
 data,
 onClick,
 active,
 className,
 label,
 size = "sm",
}: {
 id: string;
 data: DragData;
 onClick: () => void;
 active: boolean;
 className?: string;
 label: ReactNode;
 size?: "sm" | "xs";
}) => {
 const {
  attributes,
  listeners,
  setNodeRef,
  transform,
  transition,
  isDragging,
 } = useSortable({ id, data });
 const style = {
  transform: CSS.Transform.toString(transform),
  transition,
  touchAction: "none" as const,
 };
 const sizeClasses = size === "sm" ? "text-sm" : "text-xs";
 return (
  <button
   type="button"
   ref={setNodeRef}
   style={style}
   onClick={onClick}
   {...attributes}
   {...listeners}
   className={`group flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left font-semibold transition cursor-pointer active:cursor-grabbing ${
    active
    ? "border-[color:var(--accent)] bg-[color:var(--accent)] bg-opacity-10"
     : "border-[color:var(--line)] bg-white/60 hover:bg-white"
   } ${sizeClasses} ${isDragging ? "opacity-0" : ""} ${className ?? ""}`}
  >
   <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--paper-strong)] text-[color:var(--muted)]">
    <GripVertical size={14} />
   </span>
   <span className="flex-1 min-w-0">{label}</span>
  </button>
);
};

const OutlineContainer = ({
 id,
 children,
 isEmpty,
 emptyLabel,
}: {
 id: string;
 children: ReactNode;
 isEmpty?: boolean;
 emptyLabel?: string;
}) => {
 const { setNodeRef, isOver } = useDroppable({
  id: `container:${id}`,
  data: { type: "container", id } as DragData,
 });
 return (
  <div
   ref={setNodeRef}
   className={`rounded-xl transition ${
    isOver
    ? "ring-1 ring-[color:var(--accent)] ring-opacity-40 bg-[color:var(--accent)] bg-opacity-5"
     : ""
   }`}
  >
   {children}
   {isEmpty && (
    <div className="px-3 py-2 text-xs text-[color:var(--muted)]">
     {emptyLabel ?? "No columns yet."}
    </div>
   )}
  </div>
 );
};

export default function ReportTypeBuilder() {
 const { id } = useParams();
 const navigate = useNavigate();
 const { data: reportTypes = [], isLoading } = useReportTypesQuery();
 const { create, update } = useReportTypeMutations();

 const existing = reportTypes.find((type) => type.id === id);
 const existingSnapshot = useMemo(() => existing, [existing]);

 const [name, setName] = useState(existing?.name ?? "Untitled module");
 const [definition, setDefinition] = useState<ReportDefinition>(() =>
  existing?.definition ? normalizeDefinition(existing.definition) : createStarterDefinition(),
 );
 const [showPreviewModal, setShowPreviewModal] = useState(false);
 const [activeDrag, setActiveDrag] = useState<DragData | null>(null);
 const [activeDragSize, setActiveDragSize] = useState<{
  width: number;
  height: number;
 } | null>(null);
 const [activeStep, setActiveStep] = useState<1 | 2>(1);
 const [chartDefaults, setChartDefaults] = useState<ChartConfig | undefined>(
  existing?.chartDefaults,
 );
 const [yearlyChartDefaults, setYearlyChartDefaults] = useState<YearlyChartConfig | undefined>(
  existing?.yearlyChartDefaults,
 );
 const [saveNotice, setSaveNotice] = useState<string | null>(null);
 const [saveNoticeTone, setSaveNoticeTone] = useState<
  "neutral" | "error" | "success"
 >("neutral");
 const saveNoticeTimeout = useRef<number | null>(null);
 const [savingStatus, setSavingStatus] = useState<ReportType["status"] | null>(null);
 const [status, setStatus] = useState<ReportType["status"]>(
  existing?.status ?? "draft",
 );
const [selected, setSelected] = useState<{
  kind: "group" | "column";
  id: string;
 }>(() => getInitialSelection(existing?.definition ?? definition));

 useEffect(() => {
  if (existingSnapshot) {
   setName(existingSnapshot.name);
   setDefinition(normalizeDefinition(existingSnapshot.definition));
   setSelected(getInitialSelection(existingSnapshot.definition));
   setStatus(existingSnapshot.status);
   setChartDefaults(existingSnapshot.chartDefaults);
   setYearlyChartDefaults(existingSnapshot.yearlyChartDefaults);
  } else {
   const starter = createStarterDefinition();
   setName("Untitled module");
   setDefinition(starter);
   setSelected(getInitialSelection(starter));
   setStatus("draft");
   setChartDefaults(undefined);
   setYearlyChartDefaults(undefined);
  }
  setActiveStep(1);
 }, [existingSnapshot]);


 const selectedGroup = definition.groups.find(
  (group) => group.id === selected.id,
 );
 const allColumns = useMemo(
  () => getFlattenedColumns(definition),
  [definition],
 );
 const selectedColumn = allColumns.find((column) => column.id === selected.id);
 const selectedContainerId = selectedColumn
  ? getColumnContainerId(selectedColumn)
  : STANDALONE_CONTAINER_ID;
 const selectedContainerColumns = selectedColumn
  ? getContainerColumns(definition, selectedContainerId)
  : [];
 const selectedCalcCandidates = selectedColumn
  ? getCalcCandidates(selectedColumn, selectedContainerColumns)
  : [];
 const percentCandidates = selectedColumn
  ? selectedContainerColumns.filter(
     (item) =>
      item.type === "number" &&
      !item.calculation &&
      !isPercentColumn(item) &&
      item.id !== selectedColumn.id,
    )
  : [];
 const selectedIsPercent = selectedColumn ? isPercentColumn(selectedColumn) : false;

 const columnById = useMemo(
  () => new Map(allColumns.map((column) => [column.id, column])),
  [allColumns],
 );

 const activeDragLabel = useMemo(() => {
  if (!activeDrag) return null;
  if (activeDrag.type === "group") {
   return (
    definition.groups.find((group) => group.id === activeDrag.id)?.label ??
    "Group"
   );
  }
  if (activeDrag.type === "column") {
   const column = columnById.get(activeDrag.id);
   if (!column) return "Column";
   return formatOutlineLabel(column.label);
  }
  return null;
 }, [activeDrag, definition.groups, columnById]);

 const groupedOutline = useMemo(
  () =>
   definition.groups.map((group) => ({
    group,
    columns: group.columns,
   })),
  [definition.groups],
 );

 const ungroupedColumns = definition.standaloneColumns;
 const previewRows = 3;
 const showTotals = allColumns.some(
  (column) => column.type === "number" && column.aggregatable,
 );
 const hasColumns = allColumns.length > 0;
 const statusTone = status === "published" ? "success" : "warning";
 const isSaving = savingStatus !== null;

 const numericColumns = allColumns.filter(
  (column) => column.type === "number" && !isPercentColumn(column),
 );
 const columnLabelById = useMemo(
  () => buildColumnLabelMap(definition),
  [definition],
 );
 const percentById = useMemo(
  () => new Map(allColumns.map((column) => [column.id, isPercentColumn(column)])),
  [allColumns],
 );
 const xCandidates = useMemo(
  () => allColumns.filter((column) => ["text", "date"].includes(column.type)),
  [allColumns],
 );
 const yCandidates = useMemo(
  () =>
   allColumns.filter((column) => {
    if (isPercentColumn(column)) return column.chartable !== false;
    return column.type === "number" && column.chartable !== false;
   }),
  [allColumns],
 );
 const yearlySeriesCandidates = useMemo(
  () =>
   allColumns.filter(
    (column) =>
     column.type === "number" &&
     !isPercentColumn(column) &&
     column.chartable !== false,
   ),
  [allColumns],
 );
 const getDefaultSeriesType = (column: ColumnDef) =>
  isPercentColumn(column) ? "line" : "bar";
 const fallbackChart = useMemo<ChartConfig>(
  () => {
   const fallbackYKeys = yCandidates.slice(0, 2).map((column) => column.id);
   return {
    type: "bar",
    xKey: xCandidates[0]?.id,
    yKeys: fallbackYKeys,
    seriesTypes: fallbackYKeys.reduce<Record<string, "bar" | "line">>(
     (acc, key) => {
      const column = yCandidates.find((item) => item.id === key);
      if (column) acc[key] = getDefaultSeriesType(column);
      return acc;
     },
     {},
    ),
   };
  },
  [xCandidates, yCandidates],
 );
 const chartConfig = useMemo(() => {
  const base = chartDefaults ?? fallbackChart;
  const validX = base.xKey && xCandidates.some((column) => column.id === base.xKey);
  const validY = (base.yKeys ?? []).filter((key) =>
   yCandidates.some((column) => column.id === key),
  );
  const seriesTypes = base.seriesTypes ?? {};
  const nextSeriesTypes = validY.reduce<Record<string, "bar" | "line">>(
   (acc, key) => {
    const column = yCandidates.find((item) => item.id === key);
    const existing = seriesTypes[key];
    if (existing === "bar" || existing === "line") {
     acc[key] = existing;
    } else if (column) {
     acc[key] = getDefaultSeriesType(column);
    }
    return acc;
   },
   {},
  );
  return {
   type: base.type ?? fallbackChart.type,
   xKey: validX ? base.xKey : fallbackChart.xKey,
   yKeys: validY,
   seriesTypes:
    Object.keys(nextSeriesTypes).length > 0 ? nextSeriesTypes : undefined,
  };
 }, [chartDefaults, fallbackChart, xCandidates, yCandidates]);
 const updateChartDefaults = (updates: Partial<ChartConfig>) => {
  setChartDefaults((current) => ({
   ...(current ?? chartConfig),
   ...updates,
  }));
 };
 const fallbackYearlyChart = useMemo<YearlyChartConfig>(
  () => {
   const seriesIds = yearlySeriesCandidates.slice(0, 4).map((column) => column.id);
   return {
    type: "stacked-bar",
    seriesIds,
    aggregations: seriesIds.reduce<Record<string, "sum">>((acc, id) => {
     acc[id] = "sum";
     return acc;
    }, {}),
    topN: undefined,
   };
  },
  [yearlySeriesCandidates],
 );
 const yearlyChartConfig = useMemo(() => {
  const base = yearlyChartDefaults ?? fallbackYearlyChart;
  const validSeries = (base.seriesIds ?? []).filter((id) =>
   yearlySeriesCandidates.some((column) => column.id === id),
  );
  const baseAgg = base.aggregations ?? {};
  const nextAgg = validSeries.reduce<Record<string, "sum">>((acc, id) => {
   acc[id] = baseAgg[id] ?? "sum";
   return acc;
  }, {});
  return {
   type: base.type ?? fallbackYearlyChart.type,
   seriesIds: validSeries,
   aggregations: Object.keys(nextAgg).length > 0 ? nextAgg : undefined,
   topN: base.topN ?? undefined,
  };
 }, [yearlyChartDefaults, fallbackYearlyChart, yearlySeriesCandidates]);
 const updateYearlyChartDefaults = (updates: Partial<YearlyChartConfig>) => {
  setYearlyChartDefaults((current) => ({
   ...(current ?? yearlyChartConfig),
   ...updates,
  }));
 };
 const mixedKeys = useMemo(() => {
  const resolveSeries = (key: string) =>
   chartConfig.seriesTypes?.[key] ??
   (percentById.get(key) ? "line" : "bar");
  const barKeys = chartConfig.yKeys.filter((key) => resolveSeries(key) === "bar");
  const lineKeys = chartConfig.yKeys.filter((key) => resolveSeries(key) === "line");
  return { barKeys, lineKeys };
 }, [chartConfig.yKeys, chartConfig.seriesTypes, percentById]);
 const chartSampleRows = useMemo(() => {
  const rows = Array.from({ length: 5 }).map((_, rowIndex) => {
   const row: ReportRow = {};
   allColumns.forEach((column, columnIndex) => {
    if (column.type === "text") {
     row[column.id] = `Item ${rowIndex + 1}`;
    } else if (column.type === "date") {
     const day = String(rowIndex + 1).padStart(2, "0");
     row[column.id] = `2026-01-${day}`;
    } else if (column.type === "notes") {
     row[column.id] = "";
    } else if (column.type === "number") {
     const base = (rowIndex + 1) * 10 + columnIndex * 3;
     row[column.id] = String(base);
    }
   });
   return row;
  });
  return rows;
 }, [allColumns]);
 const chartPreviewData = useMemo(() => {
  return chartSampleRows.map((row, index) => {
   const entry: Record<string, string | number> = { index: index + 1 };
   allColumns.forEach((column) => {
    if (isPercentColumn(column)) {
     entry[column.id] = computePercentValue(chartSampleRows, row, column);
     return;
    }
    if (column.type === "number") {
     if (column.calculation?.kind === "sum") {
      entry[column.id] = computeRowSum(row, column.calculation.sourceColumnIds);
     } else {
      entry[column.id] = Number(row[column.id] ?? 0);
     }
    } else {
     entry[column.id] = row[column.id] ?? "";
    }
   });
   return entry;
  });
 }, [chartSampleRows, allColumns]);
 const chartReady =
  chartConfig.xKey && chartConfig.yKeys.length > 0 && chartPreviewData.length > 0;
 const yearlyPreviewSeries = useMemo(() => {
  const ids = yearlyChartConfig.seriesIds;
  const topN = yearlyChartConfig.topN ?? undefined;
  if (topN && topN > 0 && ids.length > topN) {
   return ids.slice(0, topN);
  }
  return ids;
 }, [yearlyChartConfig.seriesIds, yearlyChartConfig.topN]);
 const yearlyPreviewData = useMemo(() => {
  return Array.from({ length: 12 }).map((_, index) => {
   const entry: Record<string, string | number> = {
    label: new Date(0, index).toLocaleString("en-US", { month: "short" }),
   };
   yearlyPreviewSeries.forEach((id, seriesIndex) => {
    entry[id] = (index + 1) * (seriesIndex + 1) * 8;
   });
   return entry;
  });
 }, [yearlyPreviewSeries]);
 const yearlyChartReady = yearlyPreviewSeries.length > 0;
 const chartTooltipFormatter = useMemo<TooltipProps<string | number, string>["formatter"]>(
  () => {
   return (value, name, props) => {
    const label = typeof name === "number" ? String(name) : name;
    const key =
     typeof props?.dataKey === "number"
      ? String(props.dataKey)
      : props?.dataKey ?? label;
    if (percentById.get(key)) {
     const num = Number(value);
     if (!Number.isFinite(num)) return [value, label];
     return [`${num.toFixed(2)}%`, label];
    }
    const num = Number(value);
    if (!Number.isFinite(num)) return [value, label];
    return [num.toLocaleString("en-US", { maximumFractionDigits: 2 }), label];
   };
 },
 [percentById],
 );
 const yearlyStackedBarShape = useMemo<((props: unknown) => JSX.Element) | undefined>(() => {
  if (yearlyPreviewSeries.length === 0) return undefined;
  const Shape = (shapeProps: unknown): JSX.Element => {
   const { x, y, width, height, fill, payload, dataKey } = (shapeProps ?? {}) as {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    fill?: string;
    payload?: Record<string, string | number>;
    dataKey?: string | number;
   };
   const hiddenBar = (
    <Rectangle x={0} y={0} width={0} height={0} fill="transparent" radius={[0, 0, 0, 0]} />
   );
   if (!payload || dataKey === undefined || dataKey === null) return hiddenBar;
   const key = String(dataKey);
   const value = getNumericValue(payload, key);
   if (isZeroish(value)) return hiddenBar;
   const sign = value < 0 ? -1 : 1;
   const visibleSignedKeys = yearlyPreviewSeries.filter((seriesKey) => {
    const seriesValue = getNumericValue(payload, seriesKey);
    if (isZeroish(seriesValue)) return false;
    return (seriesValue < 0 ? -1 : 1) === sign;
   });
   if (visibleSignedKeys.length === 0) return hiddenBar;
   const isCap = visibleSignedKeys[visibleSignedKeys.length - 1] === key;
   const baseX = typeof x === "number" ? x : 0;
   const baseY = typeof y === "number" ? y : 0;
   const baseWidth = typeof width === "number" ? width : 0;
   const baseHeight = typeof height === "number" ? height : 0;
   if (baseWidth === 0 || baseHeight === 0) return hiddenBar;
   const radius: [number, number, number, number] = isCap
    ? sign > 0
      ? [6, 6, 0, 0]
      : [0, 0, 6, 6]
    : [0, 0, 0, 0];
   return (
    <Rectangle
     x={baseX}
     y={baseY}
     width={baseWidth}
     height={baseHeight}
     fill={fill}
     radius={radius}
    />
   );
  };
  Shape.displayName = "ReportTypeBuilderYearlyStackedBarShape";
  return Shape;
 }, [yearlyPreviewSeries]);
 const sensors = useSensors(
  useSensor(PointerSensor, {
   activationConstraint: {
    distance: 4,
   },
  }),
 );

 const handleDragStart = (event: DragStartEvent) => {
  const data = event.active.data.current as DragData | undefined;
  setActiveDrag(data ?? null);
  const rect = event.active.rect.current?.initial;
  if (rect) {
   setActiveDragSize({ width: rect.width, height: rect.height });
  }
 };

 const handleDragCancel = () => {
  setActiveDrag(null);
  setActiveDragSize(null);
 };

 const handleDragEnd = (event: DragEndEvent) => {
  const { active, over } = event;
  setActiveDrag(null);
  setActiveDragSize(null);
  if (!over) return;

  const activeData = active.data.current as DragData | undefined;
  const overData = over.data.current as DragData | undefined;

  if (activeData?.type === "group" && overData?.type === "group") {
   const activeIndex = definition.groups.findIndex(
    (group) => group.id === activeData.id,
   );
   const overIndex = definition.groups.findIndex(
    (group) => group.id === overData.id,
   );
   if (activeIndex === -1 || overIndex === -1 || activeIndex === overIndex)
    return;
   const nextGroups = arrayMove(definition.groups, activeIndex, overIndex);
   setDefinition((prev) => ({
    ...prev,
    groups: nextGroups,
   }));
   return;
  }

  if (activeData?.type === "column") {
   if (!columnById.get(activeData.id)) return;

   let targetContainerId: string | null = null;
   let targetColumnId: string | null = null;

   if (overData?.type === "column") {
    targetContainerId = overData.containerId;
    targetColumnId = overData.id;
   } else if (overData?.type === "container") {
    targetContainerId = overData.id;
   } else if (overData?.type === "group") {
    targetContainerId = overData.id;
   }

   if (!targetContainerId) return;
   const sourceContainerId = activeData.containerId;
   if (!sourceContainerId) return;

   setDefinition((prev) => {
    const sourceColumns = [...getContainerColumns(prev, sourceContainerId)];
    const activeIndex = sourceColumns.findIndex(
     (column) => column.id === activeData.id,
    );
    if (activeIndex === -1) return prev;

    const [moved] = sourceColumns.splice(activeIndex, 1);
    const normalizedMoved: ColumnDef = {
     ...moved,
     groupId:
      targetContainerId === STANDALONE_CONTAINER_ID
       ? undefined
       : targetContainerId,
    };

    const isSameContainer = sourceContainerId === targetContainerId;
    const targetColumns = isSameContainer
     ? sourceColumns
     : [...getContainerColumns(prev, targetContainerId)];

    let insertIndex = targetColumnId
     ? targetColumns.findIndex((column) => column.id === targetColumnId)
     : targetColumns.length;
    if (insertIndex === -1) {
     insertIndex = targetColumns.length;
    }
    if (isSameContainer && targetColumnId && activeIndex < insertIndex) {
     insertIndex -= 1;
    }

    targetColumns.splice(insertIndex, 0, normalizedMoved);

    const nextDefinition = isSameContainer
     ? setContainerColumns(prev, sourceContainerId, targetColumns)
     : setContainerColumns(
        setContainerColumns(prev, sourceContainerId, sourceColumns),
        targetContainerId,
        targetColumns,
       );

    return sanitizeCalculations(nextDefinition);
   });
  }
 };

const addGroup = () => {
  const group: HeaderGroup = { id: createId(), label: "New group", columns: [] };
  setDefinition((prev) => ({
   ...prev,
   groups: [...prev.groups, group],
  }));
  setSelected({ kind: "group", id: group.id });
 };

 const addGroupColumn = () => {
  const targetGroupId =
   selected.kind === "group" ? selected.id : definition.groups[0]?.id;
  if (targetGroupId) {
   addColumn("text", targetGroupId);
   return;
  }
  const group: HeaderGroup = { id: createId(), label: "New group", columns: [] };
  const column: ColumnDef = {
   id: createId(),
   label: "Text column",
   type: "text",
   required: false,
   aggregatable: false,
   groupId: group.id,
  };
  setDefinition((prev) =>
   sanitizeCalculations({
    ...prev,
    groups: [...prev.groups, { ...group, columns: [column] }],
   }),
  );
  setSelected({ kind: "column", id: column.id });
 };

 const addColumn = (type: Exclude<ColumnType, "percent">, containerId?: string) => {
  const targetContainerId =
   containerId ??
   (selected.kind === "group" ? selected.id : STANDALONE_CONTAINER_ID);
  const column: ColumnDef = {
   id: createId(),
   label: `${columnTypeLabels[type]} column`,
   type,
   required: false,
   aggregatable: type === "number",
   chartable: type === "number" ? true : undefined,
   groupId:
    targetContainerId === STANDALONE_CONTAINER_ID ? undefined : targetContainerId,
  };
  setDefinition((prev) => {
   const nextColumns = [
    ...getContainerColumns(prev, targetContainerId),
    column,
   ];
   return sanitizeCalculations(
    setContainerColumns(prev, targetContainerId, nextColumns),
   );
  });
  setSelected({ kind: "column", id: column.id });
 };


  const updateGroup = (
   id: string,
   updater: (group: HeaderGroup) => HeaderGroup,
  ) => {
  setDefinition((prev) => ({
   ...prev,
   groups: prev.groups.map((group) => {
    if (group.id !== id) return group;
    const next = updater({ ...group, columns: group.columns ?? [] });
    const nextColumns = (next.columns ?? group.columns ?? []).map((column) => ({
     ...column,
     groupId: group.id,
    }));
    return {
     ...next,
     columns: nextColumns,
    };
   }),
  }));
  };

 const updateColumn = (
  id: string,
  updater: (column: ColumnDef) => ColumnDef,
 ) => {
  setDefinition((prev) => {
   const updateColumns = (columns: ColumnDef[], containerId: string) =>
    columns.map((column) => {
     if (column.id !== id) return column;
     const next = updater(column);
     return {
      ...next,
      groupId:
       containerId === STANDALONE_CONTAINER_ID ? undefined : containerId,
     };
    });
   const nextDefinition: ReportDefinition = {
    ...prev,
    standaloneColumns: updateColumns(
     prev.standaloneColumns,
     STANDALONE_CONTAINER_ID,
    ),
    groups: prev.groups.map((group) => ({
     ...group,
     columns: updateColumns(group.columns, group.id),
    })),
   };
   return sanitizeCalculations(nextDefinition);
  });
 };

 const moveColumnToContainer = (columnId: string, targetId: string) => {
  setDefinition((prev) => {
   const sourceId = findColumnContainerId(prev, columnId);
   if (!sourceId || sourceId === targetId) return prev;
   const sourceColumns = [...getContainerColumns(prev, sourceId)];
   const targetColumns = [...getContainerColumns(prev, targetId)];
   const sourceIndex = sourceColumns.findIndex(
    (column) => column.id === columnId,
   );
   if (sourceIndex === -1) return prev;
   const [moved] = sourceColumns.splice(sourceIndex, 1);
   targetColumns.push({
    ...moved,
    groupId: targetId === STANDALONE_CONTAINER_ID ? undefined : targetId,
   });
   const withSource = setContainerColumns(prev, sourceId, sourceColumns);
   const withTarget = setContainerColumns(withSource, targetId, targetColumns);
   return sanitizeCalculations(withTarget);
  });
 };

 const removeGroup = (id: string) => {
  setDefinition((prev) => {
   const group = prev.groups.find((item) => item.id === id);
   const remainingGroups = prev.groups.filter((item) => item.id !== id);
   const promotedColumns = group
    ? group.columns.map((column) => ({ ...column, groupId: undefined }))
    : [];
   const nextDefinition: ReportDefinition = {
    ...prev,
    groups: remainingGroups,
    standaloneColumns: [...prev.standaloneColumns, ...promotedColumns],
   };
   setSelected(getInitialSelection(nextDefinition));
   return sanitizeCalculations(nextDefinition);
  });
 };

 const removeColumn = (id: string) => {
  setDefinition((prev) => {
   const cleanColumns = (columns: ColumnDef[], containerId: string) =>
    columns
     .filter((column) => column.id !== id)
     .map((column) => {
      const next: ColumnDef = {
       ...column,
       groupId:
        containerId === STANDALONE_CONTAINER_ID ? undefined : containerId,
      };
      if (next.percentOf === id) {
       next.percentOf = undefined;
      }
      if (!next.calculation) return next;
      const nextSources = next.calculation.sourceColumnIds.filter(
       (sourceId) => sourceId !== id,
      );
      if (nextSources.length === 0) {
       return { ...next, calculation: undefined };
      }
      if (nextSources.length === next.calculation.sourceColumnIds.length) {
       return next;
      }
      return {
       ...next,
       calculation: {
        ...next.calculation,
        sourceColumnIds: nextSources,
       },
      };
     });
   const nextDefinition: ReportDefinition = {
    ...prev,
    standaloneColumns: cleanColumns(
     prev.standaloneColumns,
     STANDALONE_CONTAINER_ID,
    ),
    groups: prev.groups.map((group) => ({
     ...group,
     columns: cleanColumns(group.columns, group.id),
    })),
   };
   setSelected(getInitialSelection(nextDefinition));
   return sanitizeCalculations(nextDefinition);
  });
 };

 const handleSave = async (status: ReportType["status"]) => {
  if (isSaving) return;
  const trimmed = name.trim() || "Untitled module";
  const now = nowIso();
  const persistedChartDefaults = chartConfig;
  const persistedYearlyDefaults = yearlyChartConfig;
  setSavingStatus(status);
  setSaveNoticeTone("neutral");
  setSaveNotice(null);
  try {
   if (existing) {
    await update.mutateAsync({
     ...existing,
     name: trimmed,
     status,
     definition,
     chartDefaults: persistedChartDefaults,
     yearlyChartDefaults: persistedYearlyDefaults,
     updatedAt: now,
    });
   } else {
    const newType: ReportType = {
     id: createId(),
     name: trimmed,
     status,
     definition,
     chartDefaults: persistedChartDefaults,
     yearlyChartDefaults: persistedYearlyDefaults,
     createdAt: now,
     updatedAt: now,
    };
    const saved = await create.mutateAsync(newType);
    navigate(`/report-types/${saved.id}/edit`);
   }
  } catch {
   setSaveNoticeTone("error");
   setSaveNotice("Failed to save module.");
   return;
  } finally {
   setSavingStatus(null);
  }
  setStatus(status);
  setSaveNoticeTone("success");
  setSaveNotice(status === "published" ? "Template published." : "Draft saved.");
  if (saveNoticeTimeout.current) {
   window.clearTimeout(saveNoticeTimeout.current);
  }
  saveNoticeTimeout.current = window.setTimeout(() => {
   setSaveNotice(null);
  }, 2000);
 };

 const handlePublish = () => {
  if (isSaving) return;
  if (activeStep === 1) {
   setActiveStep(2);
   setSaveNoticeTone("neutral");
   setSaveNotice("Configure chart defaults before publishing.");
   return;
  }
  if (!name.trim()) {
   setSaveNoticeTone("error");
  setSaveNotice("Add a module name before publishing.");
   return;
  }
  if (!hasColumns) {
   setSaveNoticeTone("error");
   setSaveNotice("Add at least one column before publishing.");
   return;
  }
  void handleSave("published");
 };

 useEffect(() => {
  if (!showPreviewModal) return;
  const handler = (event: KeyboardEvent) => {
   if (event.key === "Escape") {
    setShowPreviewModal(false);
   }
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
 }, [showPreviewModal]);

useEffect(() => {
 return () => {
  if (saveNoticeTimeout.current) {
   window.clearTimeout(saveNoticeTimeout.current);
  }
 };
}, []);

 if (isLoading && id) {
  return <div className="card p-6 text-sm text-[color:var(--muted)]">Loading module...</div>;
 }

 return (
  <div className="space-y-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
     <div>
      <p className="section-title">Template builder</p>
      <h1 className="mt-2 text-2xl font-semibold">Module editor</h1>
      <p className="mt-2 text-sm text-[color:var(--muted)]">
       Step 1: Build the header. Step 2: Set chart defaults. Step 3: Save Draft
       or Publish.
      </p>
     </div>
    <div className="flex flex-wrap items-center gap-3">
      <div className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--muted)]">
       Step {activeStep} of 2
      </div>
      <Badge
       label={status === "published" ? "Published" : "Draft"}
       tone={statusTone}
      />
      <button
       type="button"
       className="ghost-button"
       onClick={() => void handleSave("draft")}
       disabled={isSaving}
      >
       {savingStatus === "draft" && <span className="spinner spinner-sm" aria-hidden="true" />}
       {savingStatus === "draft" ? "Saving..." : "Save Draft"}
      </button>
      {activeStep === 1 ? (
       <button
        type="button"
        className="primary-button"
        onClick={() => setActiveStep(2)}
        disabled={isSaving}
       >
        Next: Chart
       </button>
      ) : (
       <>
        <button
         type="button"
         className="ghost-button"
         onClick={() => setActiveStep(1)}
         disabled={isSaving}
        >
         Back to builder
        </button>
        <button type="button" className="primary-button" onClick={handlePublish} disabled={isSaving}>
         {savingStatus === "published" && <span className="spinner spinner-sm" aria-hidden="true" />}
         {savingStatus === "published" ? "Publishing..." : "Publish"}
        </button>
       </>
      )}
      {saveNotice && (
       <span
        className={`text-xs font-semibold ${
         saveNoticeTone === "error"
          ? "text-red-600"
          : "text-[color:var(--muted)]"
        }`}
       >
        {saveNotice}
       </span>
      )}
     </div>
    </div>

   <div className="card p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
     <label className="text-sm font-semibold">Module name</label>
     <span className="text-xs text-[color:var(--muted)]">
      Template metadata
     </span>
    </div>
    <input
     value={name}
     onChange={(event) => setName(event.target.value)}
     className="mt-3 w-full rounded-xl border border-[color:var(--line)] bg-white px-4 py-3 text-sm"
    />
   </div>

   {activeStep === 1 && (
    <div className="grid gap-4 lg:grid-cols-[2.2fr_1fr]">
     <div className="min-w-0 space-y-4">
     <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
       <div>
        <p className="section-title">Header builder</p>
        <p className="mt-2 text-sm text-[color:var(--muted)]">
         Add groups (optional) and columns to shape the report header.
        </p>
       </div>
       <div className="flex flex-wrap items-center gap-2">
        <button
         type="button"
         onClick={() => addColumn("text", STANDALONE_CONTAINER_ID)}
         className="ghost-button flex items-center gap-2 !px-3 !py-1.5 text-xs"
        >
         <Plus size={12} />
         Add column
        </button>
        <button
         type="button"
         onClick={addGroup}
         className="primary-button flex items-center gap-2 !px-3 !py-1.5 text-xs"
        >
         <Plus size={12} />
         Add group
        </button>
       </div>
      </div>
      <DndContext
       sensors={sensors}
       collisionDetection={closestCenter}
       onDragStart={handleDragStart}
       onDragEnd={handleDragEnd}
       onDragCancel={handleDragCancel}
      >
       <div className="mt-4 space-y-4">
        {!hasColumns && (
         <div className="rounded-xl border border-dashed border-[color:var(--line)] bg-white/70 px-4 py-3 text-sm text-[color:var(--muted)]">
          No columns yet. Click &quot;Add column&quot; to start.
         </div>
        )}
        <div className="space-y-2">
        <div className="flex items-center justify-between">
         <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Standalone columns
         </span>
        </div>
         <OutlineContainer
          id={STANDALONE_CONTAINER_ID}
          isEmpty={ungroupedColumns.length === 0}
          emptyLabel="No standalone columns yet."
         >
          <SortableContext
           items={ungroupedColumns.map((column) => `column:${column.id}`)}
           strategy={verticalListSortingStrategy}
          >
           <div className="space-y-2">
            {ungroupedColumns.map((column) => (
             <SortableOutlineItem
              key={column.id}
              id={`column:${column.id}`}
              data={{
               type: "column",
               id: column.id,
               containerId: STANDALONE_CONTAINER_ID,
              }}
              onClick={() => setSelected({ kind: "column", id: column.id })}
              active={selected.kind === "column" && selected.id === column.id}
              size="xs"
              label={
               <>
                {formatOutlineLabel(column.label)}
                <span className="ml-2 text-[color:var(--muted)]">
                 {getColumnTypeLabel(column)}
                </span>
               </>
              }
             />
            ))}
           </div>
          </SortableContext>
         </OutlineContainer>
        </div>
        <div className="space-y-2">
        <div className="flex items-center justify-between">
         <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Header groups
         </span>
        </div>
         {definition.groups.length === 0 && (
          <div className="rounded-xl border border-dashed border-[color:var(--line)] bg-white/70 px-4 py-3 text-sm text-[color:var(--muted)]">
           No groups yet. Add a group to create multi-level headers.
          </div>
         )}
         <SortableContext
          items={definition.groups.map((group) => `group:${group.id}`)}
          strategy={verticalListSortingStrategy}
         >
          <div className="space-y-3">
           {groupedOutline.map(({ group, columns }) => (
           <div key={group.id} className="rounded-2xl border border-[color:var(--line)] bg-white/60 p-3">
             <div className="relative">
              <SortableOutlineItem
               id={`group:${group.id}`}
               data={{ type: "group", id: group.id }}
               onClick={() => setSelected({ kind: "group", id: group.id })}
               active={selected.kind === "group" && selected.id === group.id}
               label={group.label}
               className="pr-10"
              />
              <button
               type="button"
               onClick={() => addColumn("text", group.id)}
               className="ghost-button !p-2 absolute right-2 top-1/2 -translate-y-1/2"
               aria-label="Add column to group"
               title="Add column"
              >
               <Plus size={12} />
              </button>
             </div>
             <div className="mt-3">
              <OutlineContainer id={group.id} isEmpty={columns.length === 0}>
               <SortableContext
                items={columns.map((column) => `column:${column.id}`)}
                strategy={verticalListSortingStrategy}
               >
                <div className="space-y-2">
                 {columns.map((column) => (
                  <div key={column.id} className="pl-4">
                   <SortableOutlineItem
                    id={`column:${column.id}`}
                    data={{
                     type: "column",
                     id: column.id,
                     containerId: group.id,
                    }}
                    onClick={() =>
                     setSelected({ kind: "column", id: column.id })
                    }
                    active={selected.kind === "column" && selected.id === column.id}
                    size="xs"
                    className="w-full"
                    label={
                     <>
                      {formatOutlineLabel(column.label)}
                      <span className="ml-2 text-[color:var(--muted)]">
                       {getColumnTypeLabel(column)}
                      </span>
                     </>
                    }
                   />
                  </div>
                 ))}
                </div>
               </SortableContext>
              </OutlineContainer>
             </div>
            </div>
           ))}
          </div>
         </SortableContext>
        </div>
       </div>
       {typeof document !== "undefined" &&
        createPortal(
         <DragOverlay dropAnimation={{ duration: 140, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
          {activeDragLabel ? (
           <div
            className="rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm font-semibold shadow-soft"
            style={{
             width: activeDragSize?.width,
             height: activeDragSize?.height,
            }}
           >
            {activeDragLabel}
           </div>
          ) : null}
         </DragOverlay>,
         document.body,
        )}
      </DndContext>
     </section>

     <section className="card p-5">
      <div className="flex items-center justify-between">
       <p className="section-title">Live preview</p>
       <button
        type="button"
        onClick={() => setShowPreviewModal(true)}
        className="ghost-button flex items-center"
       >
        <Maximize2 size={12} />
       </button>
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[color:var(--line)] bg-white/60">
       <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
        <TableHeader
         definition={definition}
         onGroupClick={(groupId) =>
          setSelected({ kind: "group", id: groupId })
         }
         onColumnClick={(columnId) =>
          setSelected({ kind: "column", id: columnId })
         }
        />
        <tbody>
         {Array.from({ length: previewRows }).map((_, rowIndex) => (
          <tr key={`preview-${rowIndex}`}>
           {allColumns.map((column) => (
            <td
             key={column.id}
             className="border border-[color:var(--line)] p-0 py-1 align-top"
            >
             {isPercentColumn(column) ? (
              <div className="px-2 py-1 text-xs font-semibold text-[color:var(--accent-2)] truncate">
               0%
              </div>
             ) : column.type === "notes" ? (
              <div className="min-h-[44px] w-full px-2 py-1 text-xs text-[color:var(--muted)] truncate">
               Notes...
              </div>
             ) : (
              <div className="w-full px-2 py-1 text-xs text-[color:var(--muted)] truncate">
               {column.type === "number"
                ? column.calculation?.kind === "sum"
                  ? "Auto total"
                  : "0.00"
                : column.type === "date"
                  ? "YYYY-MM-DD"
                  : "Text entry"}
              </div>
             )}
            </td>
           ))}
          </tr>
         ))}
        </tbody>
        {showTotals && (
         <tfoot>
          <tr>
           {allColumns.map((column, index) => (
            <td
             key={column.id}
             className="border border-[color:var(--line)] bg-[color:var(--paper-strong)] px-3 py-2 text-xs font-semibold truncate"
            >
             {index === 0
              ? "TOTAL"
              : isPercentColumn(column)
                ? "100%"
                : column.type === "number" &&
                  column.aggregatable &&
                  !isPercentColumn(column)
                  ? "0"
                  : ""}
            </td>
           ))}
          </tr>
         </tfoot>
        )}
       </table>
      </div>
     </section>
    </div>

    <aside className="card p-5 space-y-4">
     <div>
      <p className="section-title">Properties</p>
      <div className="mt-4 text-sm text-[color:var(--muted)]">
       Select a group or column to edit its settings.
      </div>
     </div>

     {selectedGroup && selected.kind === "group" && (
      <div className="space-y-3">
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Group name
       </label>
       <input
        value={selectedGroup.label}
        onChange={(event) =>
         updateGroup(selectedGroup.id, (group) => ({
          ...group,
          label: event.target.value,
         }))
        }
        className="w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
       />
       <button
        type="button"
        onClick={() => removeGroup(selectedGroup.id)}
        className="flex items-center gap-2 text-xs font-semibold text-[color:var(--accent)]"
       >
        <Trash2 size={14} />
        Delete group
       </button>
      </div>
     )}

     {selectedColumn && selected.kind === "column" && (
      <div className="space-y-4">
       <div>
        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Column name
        </label>
        <input
         value={selectedColumn.label}
         onChange={(event) =>
          updateColumn(selectedColumn.id, (column) => ({
           ...column,
           label: event.target.value,
          }))
         }
         className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
        />
       </div>

       <div>
        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Column type
        </label>
        <select
         value={selectedColumn.type}
         onChange={(event) => {
          const nextType = event.target.value as ColumnType;
          const containerNumbers = selectedContainerColumns.filter(
           (item) =>
            item.type === "number" &&
            !item.calculation &&
            !isPercentColumn(item),
          );
          updateColumn(selectedColumn.id, (column) => ({
           ...column,
           type: nextType,
           displayAsPercent:
            nextType === "number" ? column.displayAsPercent : false,
           percentOf:
            nextType === "number" && column.displayAsPercent
             ? column.percentOf ?? containerNumbers[0]?.id ?? numericColumns[0]?.id
             : undefined,
           aggregatable:
            nextType === "number" && !column.displayAsPercent
             ? column.aggregatable
             : false,
           chartable:
            nextType === "number" ? column.chartable ?? true : undefined,
           calculation:
            nextType === "number" && !column.displayAsPercent
             ? column.calculation
             : undefined,
           required:
            nextType === "number" && column.displayAsPercent
             ? false
             : column.required,
          }));
         }}
         className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
        >
         {(["text", "number", "date", "notes"] as ColumnType[]).map((type) => (
          <option key={type} value={type}>
           {columnTypeLabels[type as Exclude<ColumnType, "percent">]}
          </option>
         ))}
        </select>
       </div>

       {selectedColumn.type === "number" && (
        <div className="space-y-3">
         {!selectedIsPercent && (
          <label className="flex items-center gap-2 text-sm">
           <input
            type="checkbox"
            checked={selectedColumn.aggregatable}
            onChange={(event) =>
             updateColumn(selectedColumn.id, (column) => ({
              ...column,
              aggregatable: event.target.checked,
             }))
            }
           />
           Include in totals
          </label>
         )}
         <label className="flex items-center gap-2 text-sm">
          <input
           type="checkbox"
           checked={selectedColumn.chartable !== false}
           onChange={(event) =>
            updateColumn(selectedColumn.id, (column) => ({
             ...column,
             chartable: event.target.checked,
            }))
           }
          />
          Allow charts
         </label>
        </div>
       )}

       <div className="space-y-4">
         <div>
          <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
           Header group
          </label>
          {definition.groups.length > 0 ? (
           <select
            value={selectedColumn.groupId ?? ""}
            onChange={(event) =>
             moveColumnToContainer(
              selectedColumn.id,
              event.target.value || STANDALONE_CONTAINER_ID,
             )
            }
            className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
           >
            <option value="">Standalone</option>
            {definition.groups.map((group) => (
             <option key={group.id} value={group.id}>
              {group.label}
             </option>
            ))}
           </select>
          ) : (
           <p className="mt-2 text-xs text-[color:var(--muted)]">
            No header groups yet. Columns stay standalone until you add one.
           </p>
          )}
         </div>

         {selectedColumn.type === "number" && (
          <div className="space-y-3">
           <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
            Auto calculation
           </label>
           {selectedCalcCandidates.length === 0 ? (
            <div className="rounded-xl border border-[color:var(--line)] bg-white/60 px-3 py-2 text-xs text-[color:var(--muted)]">
             Add another numeric column in the same group to enable row totals.
            </div>
           ) : null}
           <label className="flex items-center gap-2 text-sm">
            <input
             type="checkbox"
             disabled={selectedIsPercent}
             checked={Boolean(selectedColumn.calculation)}
             onChange={(event) =>
              updateColumn(selectedColumn.id, (column) => {
               if (!event.target.checked) {
                return { ...column, calculation: undefined };
               }
               const sources = getDefaultCalcSources(
                column,
                selectedContainerColumns,
               );
               if (sources.length === 0) {
                return { ...column, calculation: undefined };
               }
               return {
                ...column,
                calculation: { kind: "sum", sourceColumnIds: sources },
                required: false,
                aggregatable: true,
               };
              })
             }
            />
            Sum selected columns per row
           </label>
           {selectedIsPercent && (
            <div className="rounded-xl border border-[color:var(--line)] bg-white/60 px-3 py-2 text-xs text-[color:var(--muted)]">
             Percent columns cannot use row-sum calculations.
            </div>
           )}
           {selectedColumn.calculation && (
            <div className="space-y-2 rounded-xl border border-[color:var(--line)] bg-white/60 p-3">
             <div className="text-xs text-[color:var(--muted)]">
              Choose which numeric columns to sum.
             </div>
             <div className="space-y-1">
              {selectedCalcCandidates.map((column) => {
               const checked =
                selectedColumn.calculation?.sourceColumnIds.includes(column.id) ??
                false;
               return (
                <label
                 key={column.id}
                 className="flex items-center gap-2 text-xs"
                >
                 <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                   updateColumn(selectedColumn.id, (current) => {
                    const existing =
                     current.calculation?.sourceColumnIds ?? [];
                    const next = event.target.checked
                     ? [...existing, column.id]
                     : existing.filter((id) => id !== column.id);
                    return {
                     ...current,
                     calculation:
                      next.length > 0
                       ? { kind: "sum", sourceColumnIds: next }
                       : undefined,
                     required: false,
                     aggregatable: true,
                    };
                   })
                  }
                 />
                 {column.label}
                </label>
               );
              })}
             </div>
            </div>
           )}
           <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
             <input
              type="checkbox"
              checked={selectedIsPercent}
              onChange={(event) => {
               const enabled = event.target.checked;
               updateColumn(selectedColumn.id, (column) => {
                if (!enabled) {
                 return {
                  ...column,
                  displayAsPercent: false,
                  percentOf: undefined,
                 };
                }
                const fallback =
                 percentCandidates[0]?.id ?? numericColumns[0]?.id;
                return {
                 ...column,
                 displayAsPercent: true,
                 percentOf: column.percentOf ?? fallback,
                 aggregatable: false,
                 required: false,
                 calculation: undefined,
                };
               });
              }}
             />
             Show as percent
            </label>
            {selectedIsPercent && (
             <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
               Percent of
              </label>
              <select
               value={selectedColumn.percentOf ?? ""}
               onChange={(event) =>
                updateColumn(selectedColumn.id, (column) => ({
                 ...column,
                 percentOf: event.target.value || undefined,
                }))
               }
               className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              >
               <option value="">Select numeric column</option>
               {percentCandidates.map((column) => (
                <option key={column.id} value={column.id}>
                 {column.label}
                </option>
               ))}
              </select>
              {percentCandidates.length === 0 && (
               <p className="mt-2 text-xs text-[color:var(--muted)]">
                Add a numeric column to compute percentages.
               </p>
              )}
             </div>
            )}
           </div>
          </div>
         )}

         {!selectedIsPercent && (
          <label className="flex items-center gap-2 text-sm">
           <input
            type="checkbox"
            checked={selectedColumn.required}
            onChange={(event) =>
             updateColumn(selectedColumn.id, (column) => ({
              ...column,
              required: event.target.checked,
             }))
            }
           />
           Required entry
          </label>
         )}
       </div>

       <button
        type="button"
        onClick={() => removeColumn(selectedColumn.id)}
        className="flex items-center gap-2 text-xs font-semibold text-[color:var(--accent)]"
       >
        <Trash2 size={14} />
        Delete column
       </button>
      </div>
     )}
     </aside>
    </div>
   )}

   {activeStep === 2 && (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_1.6fr]">
     <div className="space-y-4">
      <section className="card p-6 space-y-4">
      <div>
       <p className="section-title">Chart defaults</p>
       <p className="mt-2 text-sm text-[color:var(--muted)]">
        Set the default chart view for reports created from this template.
       </p>
      </div>

      <div>
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Chart type
       </label>
       <div className="mt-2 flex gap-2">
        {(["bar", "line", "mixed"] as const).map((type) => (
         <button
          key={type}
          type="button"
          onClick={() => updateChartDefaults({ type })}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
           chartConfig.type === type
            ? "bg-[color:var(--ink)] text-white"
            : "border border-[color:var(--line)] text-[color:var(--ink)]"
          }`}
         >
          {type === "bar" ? "Bar chart" : type === "line" ? "Line chart" : "Mixed chart"}
         </button>
        ))}
       </div>
      </div>

      <div>
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        X-axis column
       </label>
       <select
        value={chartConfig.xKey ?? ""}
        onChange={(event) => updateChartDefaults({ xKey: event.target.value })}
        className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
       >
        <option value="">Select column</option>
        {xCandidates.map((column) => (
         <option key={column.id} value={column.id}>
          {columnLabelById.get(column.id) ?? column.label}
         </option>
        ))}
       </select>
      </div>

      <div>
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Y-axis metrics
       </label>
       <div className="mt-2 space-y-2">
        {yCandidates.map((column) => {
         const checked = chartConfig.yKeys.includes(column.id);
         const seriesType =
          chartConfig.seriesTypes?.[column.id] ?? getDefaultSeriesType(column);
         return (
          <div key={column.id} className="flex items-center justify-between gap-3 text-sm">
           <label className="flex items-center gap-2">
            <input
             type="checkbox"
             checked={checked}
             onChange={(event) => {
              const next = event.target.checked
               ? [...chartConfig.yKeys, column.id]
               : chartConfig.yKeys.filter((key) => key !== column.id);
              const nextSeries = { ...(chartConfig.seriesTypes ?? {}) };
              if (event.target.checked) {
               nextSeries[column.id] = nextSeries[column.id] ?? getDefaultSeriesType(column);
              } else {
               delete nextSeries[column.id];
              }
              updateChartDefaults({
               yKeys: next,
               seriesTypes: Object.keys(nextSeries).length > 0 ? nextSeries : undefined,
              });
             }}
            />
            {columnLabelById.get(column.id) ?? column.label}
            <span className="text-xs text-[color:var(--muted)]">
             ({isPercentColumn(column) ? "percent" : column.type})
            </span>
           </label>
           {chartConfig.type === "mixed" && checked && (
            <div className="flex items-center gap-1 rounded-full border border-[color:var(--line)] bg-white/70 p-1 text-[11px] font-semibold">
             {(["bar", "line"] as const).map((kind) => (
              <button
               key={kind}
               type="button"
               onClick={() =>
                updateChartDefaults({
                 seriesTypes: {
                  ...(chartConfig.seriesTypes ?? {}),
                  [column.id]: kind,
                 },
                })
               }
               className={`rounded-full px-2 py-1 transition ${
                seriesType === kind
                 ? "bg-[color:var(--ink)] text-white"
                 : "text-[color:var(--ink)]"
               }`}
              >
               {kind === "bar" ? "Bar" : "Line"}
              </button>
             ))}
            </div>
           )}
          </div>
         );
        })}
        {yCandidates.length === 0 && (
         <p className="text-xs text-[color:var(--muted)]">
          Add numeric columns to chart values.
         </p>
        )}
       </div>
      </div>
      </section>

      <section className="card p-6 space-y-4">
       <div>
        <p className="section-title">Yearly chart defaults</p>
        <p className="mt-2 text-sm text-[color:var(--muted)]">
         Yearly charts must be month-based summaries, not per-person charts.
        </p>
       </div>

       <div>
        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Chart type
        </label>
        <div className="mt-2 flex gap-2">
         {(["stacked-bar", "multi-line"] as const).map((type) => (
          <button
           key={type}
           type="button"
           onClick={() => updateYearlyChartDefaults({ type })}
           className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
            yearlyChartConfig.type === type
             ? "bg-[color:var(--ink)] text-white"
             : "border border-[color:var(--line)] text-[color:var(--ink)]"
           }`}
          >
           {type === "stacked-bar" ? "Stacked bar" : "Multi-line"}
          </button>
         ))}
        </div>
       </div>

       <div>
        <div className="flex items-center justify-between gap-3">
         <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Categories (series)
         </label>
         <span className="text-xs text-[color:var(--muted)]">X-axis: Jan-Dec</span>
        </div>
        <div className="mt-2 space-y-2">
         {yearlySeriesCandidates.map((column) => {
          const checked = yearlyChartConfig.seriesIds.includes(column.id);
          return (
           <div key={column.id} className="flex items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2">
             <input
              type="checkbox"
              checked={checked}
              onChange={(event) => {
               const next = event.target.checked
                ? [...yearlyChartConfig.seriesIds, column.id]
                : yearlyChartConfig.seriesIds.filter((id) => id !== column.id);
               const nextAgg = { ...(yearlyChartConfig.aggregations ?? {}) };
               if (event.target.checked) {
                nextAgg[column.id] = "sum";
               } else {
                delete nextAgg[column.id];
               }
               updateYearlyChartDefaults({
                seriesIds: next,
                aggregations:
                 Object.keys(nextAgg).length > 0 ? nextAgg : undefined,
               });
              }}
             />
             {columnLabelById.get(column.id) ?? column.label}
            </label>
            <select
             value={(yearlyChartConfig.aggregations ?? {})[column.id] ?? "sum"}
             disabled={!checked}
             onChange={(event) => {
              const value = event.target.value === "sum" ? "sum" : "sum";
              updateYearlyChartDefaults({
               aggregations: {
                ...(yearlyChartConfig.aggregations ?? {}),
                [column.id]: value,
               },
              });
             }}
             className="rounded-full border border-[color:var(--line)] bg-white px-3 py-1 text-xs font-semibold text-[color:var(--ink)] disabled:opacity-50"
            >
             <option value="sum">SUM</option>
            </select>
           </div>
          );
         })}
         {yearlySeriesCandidates.length === 0 && (
          <p className="text-xs text-[color:var(--muted)]">
           Add numeric columns to build the yearly summary.
          </p>
         )}
        </div>
       </div>

       <div>
        <label className="flex items-center gap-2 text-sm">
         <input
          type="checkbox"
          checked={Boolean(yearlyChartConfig.topN && yearlyChartConfig.topN > 0)}
          onChange={(event) =>
           updateYearlyChartDefaults({
            topN: event.target.checked ? 5 : undefined,
           })
          }
         />
         Show Top N categories
        </label>
        {yearlyChartConfig.topN && yearlyChartConfig.topN > 0 && (
         <input
          type="number"
          min={1}
          value={yearlyChartConfig.topN}
          onChange={(event) =>
           updateYearlyChartDefaults({
            topN: Math.max(1, Number(event.target.value) || 1),
           })
          }
          className="mt-2 w-24 rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
         />
        )}
       </div>
      </section>
     </div>

     <div className="space-y-4">
      <section className="card p-6">
      <p className="section-title">Live chart preview</p>
      {!chartReady ? (
       <div className="mt-6 text-sm text-[color:var(--muted)]">
        Pick an X-axis and at least one metric to preview the chart.
       </div>
      ) : (
       <div className="mt-6 h-[360px]">
        <ResponsiveContainer width="100%" height="100%">
         {chartConfig.type === "bar" ? (
          <BarChart
           data={chartPreviewData}
           margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
           barCategoryGap="28%"
           barGap={6}
          >
           <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
           <XAxis
            dataKey={chartConfig.xKey}
            tick={{ fontSize: 12 }}
            padding={{ left: 16, right: 16 }}
           />
           <YAxis tick={{ fontSize: 12 }} />
           <Tooltip formatter={chartTooltipFormatter} />
           <Legend />
           {chartConfig.yKeys.map((key, index) => (
            <Bar
             key={key}
             dataKey={key}
             name={columnLabelById.get(key) ?? key}
             fill={index % 2 === 0 ? "#d26b2b" : "#1f6f61"}
             radius={[6, 6, 0, 0]}
            />
           ))}
          </BarChart>
         ) : chartConfig.type === "line" ? (
          <LineChart data={chartPreviewData} margin={{ top: 24, right: 20, bottom: 24, left: 12 }}>
           <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
           <XAxis
            dataKey={chartConfig.xKey}
            tick={{ fontSize: 12 }}
            padding={{ left: 16, right: 16 }}
           />
           <YAxis tick={{ fontSize: 12 }} />
           <Tooltip formatter={chartTooltipFormatter} />
           <Legend />
           {chartConfig.yKeys.map((key, index) => (
            <Line
             key={key}
             type="monotone"
             dataKey={key}
             name={columnLabelById.get(key) ?? key}
             stroke={index % 2 === 0 ? "#d26b2b" : "#1f6f61"}
             strokeWidth={3}
             dot={{ r: 4 }}
            />
           ))}
          </LineChart>
         ) : (
          <ComposedChart
           data={chartPreviewData}
           margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
           barCategoryGap="28%"
           barGap={6}
          >
           <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
           <XAxis
            dataKey={chartConfig.xKey}
            tick={{ fontSize: 12 }}
            padding={{ left: 16, right: 16 }}
           />
           <YAxis tick={{ fontSize: 12 }} />
           <Tooltip formatter={chartTooltipFormatter} />
           <Legend />
           {mixedKeys.barKeys.map((key, index) => (
            <Bar
             key={key}
             dataKey={key}
             name={columnLabelById.get(key) ?? key}
             fill={index % 2 === 0 ? "#d26b2b" : "#1f6f61"}
             radius={[6, 6, 0, 0]}
            />
           ))}
           {mixedKeys.lineKeys.map((key, index) => (
            <Line
             key={key}
             type="monotone"
             dataKey={key}
             name={columnLabelById.get(key) ?? key}
             stroke={index % 2 === 0 ? "#1f6f61" : "#d26b2b"}
             strokeWidth={3}
             dot={{ r: 4 }}
            />
           ))}
          </ComposedChart>
        )}
       </ResponsiveContainer>
      </div>
      )}
      </section>

      <section className="card p-6">
       <p className="section-title">Yearly chart preview</p>
       {!yearlyChartReady ? (
        <div className="mt-6 text-sm text-[color:var(--muted)]">
         Select at least one numeric category for the yearly summary.
        </div>
       ) : (
        <div className="mt-6 h-[320px]">
         <ResponsiveContainer width="100%" height="100%">
          {yearlyChartConfig.type === "multi-line" ? (
           <LineChart data={yearlyPreviewData} margin={{ top: 24, right: 20, bottom: 24, left: 12 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} padding={{ left: 16, right: 16 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={chartTooltipFormatter} />
            <Legend />
            {yearlyPreviewSeries.map((key, index) => (
             <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={columnLabelById.get(key) ?? key}
              stroke={index % 2 === 0 ? "#d26b2b" : "#1f6f61"}
              strokeWidth={3}
              dot={{ r: 3 }}
             />
            ))}
           </LineChart>
          ) : (
           <BarChart data={yearlyPreviewData} margin={{ top: 24, right: 20, bottom: 24, left: 12 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} padding={{ left: 16, right: 16 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={chartTooltipFormatter} />
            <Legend />
            {yearlyPreviewSeries.map((key, index) => (
             <Bar
              key={key}
              dataKey={key}
              name={columnLabelById.get(key) ?? key}
              stackId="yearly"
              fill={index % 2 === 0 ? "#d26b2b" : "#1f6f61"}
              shape={yearlyStackedBarShape}
             />
            ))}
           </BarChart>
          )}
         </ResponsiveContainer>
        </div>
       )}
      </section>
     </div>
    </div>
   )}

   {showPreviewModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 relative">
     <button
      type="button"
      aria-label="Close preview"
      className="absolute inset-0 bg-black/40"
      onClick={() => setShowPreviewModal(false)}
     />
     <div
      className="card max-h-[85vh] w-full max-w-6xl overflow-hidden bg-white/95 relative z-10"
      onClick={(event) => event.stopPropagation()}
     >
      <div className="flex items-center justify-between border-b border-[color:var(--line)] px-6 py-4">
       <div>
        <div className="text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Expanded preview
        </div>
        <div className="mt-1 text-lg font-semibold">Live preview</div>
       </div>
       <button
        type="button"
        onClick={() => setShowPreviewModal(false)}
        className="ghost-button flex items-center gap-2"
       >
        <X size={16} />
        Close
       </button>
      </div>
      <div className="max-h-[70vh] overflow-auto px-6 py-4">
       <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
        <TableHeader definition={definition} />
        <tbody>
         {Array.from({ length: previewRows }).map((_, rowIndex) => (
          <tr key={`modal-preview-${rowIndex}`}>
           {allColumns.map((column) => (
            <td
             key={`modal-${column.id}`}
             className="border border-[color:var(--line)] p-0 py-1 align-top"
            >
             {isPercentColumn(column) ? (
              <div className="px-2 py-1 text-xs font-semibold text-[color:var(--accent-2)] truncate">
               0%
              </div>
             ) : column.type === "notes" ? (
              <div className="min-h-[44px] w-full px-2 py-1 text-xs text-[color:var(--muted)] truncate">
               Notes...
              </div>
             ) : (
              <div className="w-full px-2 py-1 text-xs text-[color:var(--muted)] truncate">
               {column.type === "number"
                ? column.calculation?.kind === "sum"
                  ? "Auto total"
                  : "0.00"
                : column.type === "date"
                  ? "YYYY-MM-DD"
                  : "Text entry"}
              </div>
             )}
            </td>
           ))}
          </tr>
         ))}
        </tbody>
        {showTotals && (
         <tfoot>
          <tr>
           {allColumns.map((column, index) => (
            <td
             key={`modal-total-${column.id}`}
             className="border border-[color:var(--line)] bg-[color:var(--paper-strong)] px-3 py-2 text-xs font-semibold truncate"
            >
            {index === 0
              ? "TOTAL"
              : isPercentColumn(column)
                ? "100%"
                : column.type === "number" &&
                  column.aggregatable &&
                  !isPercentColumn(column)
                  ? "0"
                  : ""}
            </td>
           ))}
          </tr>
         </tfoot>
        )}
       </table>
      </div>
     </div>
    </div>
   )}

  </div>
 );
}
