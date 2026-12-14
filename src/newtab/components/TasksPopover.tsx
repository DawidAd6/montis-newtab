import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pencil, Pin, Plus, Trash2, X } from 'lucide-react';
import type { TaskItem } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface TasksPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TasksPopover({ isOpen, onClose }: TasksPopoverProps) {
  const taskLists = useAppStore((s) => s.taskLists);
  const activeTaskListId = useAppStore((s) => s.activeTaskListId);
  const tasks = useAppStore((s) => s.tasks);
  const topTaskId = useAppStore((s) => s.topTaskId);

  const selectTaskList = useAppStore((s) => s.selectTaskList);
  const addTaskList = useAppStore((s) => s.addTaskList);
  const deleteTaskList = useAppStore((s) => s.deleteTaskList);
  const addTask = useAppStore((s) => s.addTask);
  const toggleTask = useAppStore((s) => s.toggleTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const clearCompletedTasks = useAppStore((s) => s.clearCompletedTasks);
  const pinTopTask = useAppStore((s) => s.pinTopTask);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const cancelEditRef = useRef(false);
  const [newTaskText, setNewTaskText] = useState('');
  const [addingList, setAddingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-tasks-trigger="true"]')) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
        } else if (addingList) {
          setAddingList(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, editingId, addingList]);

  if (!isOpen) return null;

  const listTasks = tasks.filter((t) => t.listId === activeTaskListId);
  const remainingCount = listTasks.filter((t) => !t.completed).length;
  const completedCount = listTasks.length - remainingCount;
  const activeList = taskLists.find((l) => l.id === activeTaskListId) ?? taskLists[0];

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;
    const ok = await addTask(newTaskText, activeTaskListId);
    if (ok) setNewTaskText('');
  };

  const handleAddList = async (e: FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const ok = await addTaskList(newListName);
    if (ok) {
      setNewListName('');
      setAddingList(false);
    }
  };

  const startEdit = (task: TaskItem) => {
    cancelEditRef.current = false;
    setEditingId(task.id);
    setEditingText(task.text);
  };

  const commitEdit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      return;
    }
    if (!editingId) return;
    if (editingText.trim()) {
      await updateTask(editingId, editingText);
    }
    setEditingId(null);
  };

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-88px)] w-[320px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[360px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Tasks</h2>
            <p className="text-[11px] text-white/68">
              {activeList?.name ?? 'Tasks'} · {remainingCount} remaining
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAddingList((v) => !v)}
              aria-label="New task list"
              title="New list"
              className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tasks panel"
              title="Close"
              className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Multi-list selector */}
        <div className="glass-scroll mb-3 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-1">
          {taskLists.map((list) => {
            const isSelected = list.id === activeTaskListId;
            const openCount = tasks.filter((t) => t.listId === list.id && !t.completed).length;
            return (
              <div key={list.id} className="group/tab flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => void selectTaskList(list.id)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? 'bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34)]'
                      : 'text-white/74 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <span>{list.name}</span>
                  {openCount > 0 && (
                    <span className="text-[10px] tabular-nums opacity-75">{openCount}</span>
                  )}
                </button>
                {isSelected && taskLists.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void deleteTaskList(list.id)}
                    aria-label={`Delete list ${list.name}`}
                    title={`Delete ${list.name} list`}
                    className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-white/55 transition hover:bg-red-500/25 hover:text-red-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Optional new list inline form */}
        {addingList && (
          <form onSubmit={(e) => void handleAddList(e)} className="mb-3 flex shrink-0 gap-1.5">
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="New list name..."
              maxLength={30}
              autoFocus
              className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-white/18 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/26"
            >
              Add
            </button>
          </form>
        )}

        {/* Task rows: transparent by default with 0.08 hairline divider and hover highlight */}
        <ul className="glass-scroll mb-3 min-h-0 max-h-64 flex-1 overflow-y-auto pr-1">
          {listTasks.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-white/66">
              No tasks in {activeList?.name}. Add one below or pin your main priority.
            </li>
          ) : (
            listTasks.map((task) => {
              const isPinned = topTaskId === task.id;
              const isEditing = editingId === task.id;

              return (
                <li
                  key={task.id}
                  className={`glass-list-row group flex items-center gap-2 rounded-lg px-2 py-2 ${
                    isPinned ? 'glass-list-row--active' : ''
                  }`}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={task.completed}
                    aria-label={task.completed ? `Mark "${task.text}" incomplete` : `Complete "${task.text}"`}
                    onClick={() => void toggleTask(task.id)}
                    className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border transition ${
                      task.completed
                        ? 'border-white/90 bg-white/90 text-slate-900'
                        : 'border-white/55 text-transparent hover:border-white'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </button>

                  {isEditing ? (
                    <form onSubmit={(e) => void commitEdit(e)} className="flex min-w-0 flex-1 gap-1">
                      <input
                        type="text"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            cancelEditRef.current = true;
                            setEditingId(null);
                          }
                        }}
                        onBlur={() => void commitEdit()}
                        maxLength={160}
                        autoFocus
                        className="glass-field min-w-0 flex-1 rounded-lg px-2 py-0.5 text-xs text-white"
                      />
                    </form>
                  ) : (
                    <span
                      onDoubleClick={() => startEdit(task)}
                      className={`min-w-0 flex-1 truncate text-xs text-white/95 ${
                        task.completed ? 'line-through opacity-55' : ''
                      }`}
                      title={task.text}
                    >
                      {task.text}
                    </span>
                  )}

                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => void pinTopTask(task.id)}
                        aria-label={isPinned ? 'Unpin Top Task' : 'Pin as Top Task'}
                        title={isPinned ? 'Unpin Top Task' : 'Pin as Top Task'}
                        className={`cursor-pointer rounded-full p-1 transition ${
                          isPinned
                            ? 'bg-[var(--pm-accent-soft)] text-white opacity-100'
                            : 'text-white/65 opacity-0 group-hover:opacity-100 hover:bg-white/16 hover:text-white focus-visible:opacity-100'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(task)}
                        aria-label={`Edit ${task.text}`}
                        title="Edit"
                        className="cursor-pointer rounded-full p-1 text-white/65 opacity-0 transition group-hover:opacity-100 hover:bg-white/16 hover:text-white focus-visible:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTask(task.id)}
                        aria-label={`Delete ${task.text}`}
                        title="Delete"
                        className="cursor-pointer rounded-full p-1 text-white/65 opacity-0 transition group-hover:opacity-100 hover:bg-red-500/25 hover:text-red-200 focus-visible:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>

        {/* Add task form */}
        <form
          onSubmit={(e) => void handleAddTask(e)}
          className="flex shrink-0 items-center gap-1.5 border-t border-white/[0.08] pt-3"
        >
          <input
            type="text"
            value={newTaskText}
            onChange={(e) => setNewTaskText(e.target.value)}
            placeholder={`Add task to ${activeList?.name ?? 'list'}...`}
            maxLength={160}
            className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            aria-label="Add task"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition hover:bg-white/26 active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        {/* Clear completed footer */}
        {completedCount > 0 && (
          <div className="mt-2 flex shrink-0 items-center justify-end">
            <button
              type="button"
              onClick={() => void clearCompletedTasks(activeTaskListId)}
              className="cursor-pointer text-[11px] text-white/65 transition hover:text-white"
            >
              Clear {completedCount} completed
            </button>
          </div>
        )}
      </GlassSurface>
    </div>,
    document.body
  );
}
