import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripIcon } from './Icons.jsx'

const verticalOnly = ({ transform }) => ({ ...transform, x: 0 })

// 可上下拖曳排序的清單，支援滑鼠、觸控與鍵盤；onReorder 會收到新的 id 順序。
export default function SortableList({ ids, onReorder, className, children }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return
    onReorder(arrayMove(ids, ids.indexOf(active.id), ids.indexOf(over.id)))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className={className}>{children}</ul>
      </SortableContext>
    </DndContext>
  )
}

// 回傳 <li> 的屬性、拖曳中狀態，以及拖曳把手。
export function useSortableItem({ id, name, disabled, handleClassName = '' }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  return {
    isDragging,
    itemProps: {
      ref: setNodeRef,
      style: { transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition },
    },
    handle: !disabled && (
      <button
        ref={setActivatorNodeRef}
        type="button"
        className={`btn-icon cursor-grab touch-none active:cursor-grabbing ${handleClassName}`}
        {...attributes}
        {...listeners}
        aria-label={`拖曳排序：${name}`}
      >
        <GripIcon />
      </button>
    ),
  }
}
