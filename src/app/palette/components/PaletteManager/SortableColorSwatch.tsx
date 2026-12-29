import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ColorSwatch } from "./ColorSwatch";
import { ColorSwatchProps } from "./types";

interface SortableColorSwatchProps extends ColorSwatchProps {
  id: string;
}

export function SortableColorSwatch({ id, ...props }: SortableColorSwatchProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: props.isPendingRemoval });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    position: isDragging ? "relative" as const : undefined,
  };

  return (
    <div
      id={"palette-swatch-" + id}
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      // touch-manipulation (not touch-none) so swipes still scroll the
      // page on mobile; the TouchSensor's long-press starts a drag.
      className="min-w-0 flex-1 touch-manipulation select-none rounded-lg focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-sky-200"
    >
      <ColorSwatch 
        id={id} 
        {...props} 
        // Pass drag state to show visual feedback if needed
        // isDragging={isDragging} 
      />
    </div>
  );
}
