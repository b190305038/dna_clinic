import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Search, Plus, Clock, ArrowRight, ArrowLeft, Trash2, AlertCircle } from 'lucide-react';
import { 
  useListTasks, 
  useCreateTask, 
  useUpdateTask,
  getListTasksQueryKey,
  useListPatients 
} from '@workspace/api-client-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO, isPast } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { deleteMutationOptions, getSaveErrorMessage, saveMutationOptions } from '@/lib/save-error';

export default function Tasks() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedRole, setAssignedRole] = useState('doctor');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [patientId, setPatientId] = useState('');
  
  const { data: tasks, isLoading } = useListTasks();
  const { data: patients } = useListPatients();
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
      if (!res.ok) throw { status: res.status };
    },
    ...deleteMutationOptions('task', () => {
      queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
      setDeleteError(null);
      setDeleteId(null);
    }, setDeleteError),
  });

  const filteredTasks = tasks?.filter(task => 
    task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (task.patientName && task.patientName.toLowerCase().includes(searchTerm.toLowerCase()))
  ) || [];

  const pendingTasks = filteredTasks.filter(t => t.status === 'pending');
  const inProgressTasks = filteredTasks.filter(t => t.status === 'in_progress');
  const doneTasks = filteredTasks.filter(t => t.status === 'completed');

  const handleOpenCreate = () => {
    setSaveError(null);
    setTitle('');
    setDescription('');
    setAssignedRole('nurse');
    setPriority('medium');
    setDueDate(new Date().toISOString().split('T')[0]);
    setPatientId('');
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!title || !dueDate || !patientId) return;
    setSaveError(null);

    createTask.mutate(
      { data: {
        title,
        description: description || undefined,
        assignedRole,
        priority,
        dueDate,
        patientId: Number(patientId)
      } },
      saveMutationOptions(
        'task',
        () => {
          queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
          setIsDialogOpen(false);
        },
        setSaveError,
      )
    );
  };

  const moveTask = (id: number, newStatus: string) => {
    setStatusError(null);
    updateTask.mutate(
      { id, data: { status: newStatus } },
      {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() }),
        onError: (error) => setStatusError(getSaveErrorMessage(error, 'task status')),
      }
    );
  };

  const getPriorityColor = (p: string) => {
    switch (p) {
      case 'high': return 'bg-red-100 text-red-700';
      case 'medium': return 'bg-amber-100 text-amber-700';
      case 'low': return 'bg-blue-100 text-blue-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  const getRoleColor = (r: string) => {
    switch (r) {
      case 'doctor': return 'border-purple-200 text-purple-700 bg-purple-50';
      case 'nurse': return 'border-emerald-200 text-emerald-700 bg-emerald-50';
      case 'receptionist': return 'border-blue-200 text-blue-700 bg-blue-50';
      default: return 'border-slate-200 text-slate-700 bg-slate-50';
    }
  };

  const TaskCard = ({ task }: { task: any }) => (
    <div className="bg-card border border-border/60 rounded-xl p-4 shadow-sm hover:border-primary/40 transition-colors flex flex-col gap-3 group">
      <div className="flex justify-between items-start">
        <div className="flex gap-2">
          <Badge className={`${getPriorityColor(task.priority)} shadow-none border-none hover:${getPriorityColor(task.priority)}`}>
            {task.priority}
          </Badge>
          <Badge variant="outline" className={`${getRoleColor(task.assignedRole)} capitalize`}>
            {task.assignedRole}
          </Badge>
        </div>
        <Button aria-label={`Delete ${task.title}`} variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => { e.stopPropagation(); setDeleteError(null); setDeleteId(task.id); }}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      
      <div>
        <h4 className="font-semibold text-foreground leading-tight mb-1">{task.title}</h4>
        {task.patientName && (
          <p className="text-xs font-medium text-primary mb-2 flex items-center">
            {task.patientName}
          </p>
        )}
        <p className="text-sm text-muted-foreground line-clamp-2">{task.description}</p>
      </div>

      <div className="flex items-center justify-between mt-auto pt-3 border-t border-border/50">
        <div className={`flex items-center text-xs font-medium ${isPast(parseISO(task.dueDate)) && task.status !== 'completed' ? 'text-red-500' : 'text-muted-foreground'}`}>
          <Clock className="mr-1 h-3.5 w-3.5" />
          {format(parseISO(task.dueDate), 'MMM dd')}
        </div>
        
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {task.status === 'in_progress' && (
            <Button variant="outline" size="icon" className="h-7 w-7" disabled={updateTask.isPending} onClick={() => moveTask(task.id, 'pending')}>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          )}
          {task.status === 'completed' && (
            <Button variant="outline" size="icon" className="h-7 w-7" disabled={updateTask.isPending} onClick={() => moveTask(task.id, 'in_progress')}>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          )}
          {task.status === 'pending' && (
            <Button variant="outline" size="icon" className="h-7 w-7" disabled={updateTask.isPending} onClick={() => moveTask(task.id, 'in_progress')}>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
          {task.status === 'in_progress' && (
            <Button variant="outline" size="icon" className="h-7 w-7 bg-green-50 text-green-600 hover:bg-green-100 hover:text-green-700" disabled={updateTask.isPending} onClick={() => moveTask(task.id, 'completed')}>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <MainLayout>
      <div className="space-y-6 h-full flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Task Board</h1>
            <p className="text-muted-foreground mt-1">Manage clinical workflows and duties.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Search tasks..." 
                className="pl-9 bg-background"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Button onClick={handleOpenCreate}>
              <Plus className="mr-2 h-4 w-4" />
              New Task
            </Button>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 flex-1 pb-8">
          {statusError && (
            <Alert variant="destructive" className="md:col-span-3">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Task status not updated</AlertTitle>
              <AlertDescription>{statusError}</AlertDescription>
            </Alert>
          )}
          {/* TO DO COLUMN */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300"></span>
                To Do
              </h3>
              <Badge variant="secondary">{pendingTasks.length}</Badge>
            </div>
            <div className="flex flex-col gap-3">
              {isLoading ? (
                <Skeleton className="h-32 w-full rounded-xl" />
              ) : pendingTasks.map(task => (
                <TaskCard key={task.id} task={task} />
              ))}
              {!isLoading && pendingTasks.length === 0 && (
                <div className="border-2 border-dashed border-border/50 rounded-xl p-8 text-center text-muted-foreground text-sm">
                  No tasks in queue.
                </div>
              )}
            </div>
          </div>

          {/* IN PROGRESS COLUMN */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-400"></span>
                In Progress
              </h3>
              <Badge variant="secondary">{inProgressTasks.length}</Badge>
            </div>
            <div className="flex flex-col gap-3">
              {isLoading ? (
                <Skeleton className="h-32 w-full rounded-xl" />
              ) : inProgressTasks.map(task => (
                <TaskCard key={task.id} task={task} />
              ))}
              {!isLoading && inProgressTasks.length === 0 && (
                <div className="border-2 border-dashed border-border/50 rounded-xl p-8 text-center text-muted-foreground text-sm">
                  Ready for work.
                </div>
              )}
            </div>
          </div>

          {/* DONE COLUMN */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-green-500"></span>
                Done
              </h3>
              <Badge variant="secondary">{doneTasks.length}</Badge>
            </div>
            <div className="flex flex-col gap-3 opacity-70">
              {isLoading ? (
                <Skeleton className="h-32 w-full rounded-xl" />
              ) : doneTasks.map(task => (
                <TaskCard key={task.id} task={task} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={(open) => {
        setIsDialogOpen(open);
        if (open) setSaveError(null);
      }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Create Task</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label>Task Title *</Label>
              <Input 
                placeholder="e.g. Review bloodwork for John..." 
                value={title} 
                onChange={(e) => setTitle(e.target.value)} 
              />
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea 
                placeholder="Details about what needs to be done..."
                value={description} 
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Assigned Role *</Label>
                <Select value={assignedRole} onValueChange={setAssignedRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="doctor">Doctor</SelectItem>
                    <SelectItem value="nurse">Nurse</SelectItem>
                    <SelectItem value="physiotherapist">Physiotherapist</SelectItem>
                    <SelectItem value="nutritionist">Nutritionist</SelectItem>
                    <SelectItem value="receptionist">Receptionist</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Priority *</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Due Date *</Label>
                <Input 
                  type="date" 
                  value={dueDate} 
                  onChange={(e) => setDueDate(e.target.value)} 
                />
              </div>
              <div className="space-y-2">
                <Label>Related Patient (Optional)</Label>
                <Select value={patientId} onValueChange={setPatientId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select patient" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {patients?.map(p => (
                      <SelectItem key={p.id} value={p.id.toString()}>
                        {p.firstName} {p.lastName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {saveError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Task not saved</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createTask.isPending}>
              {createTask.isPending ? 'Saving...' : 'Create Task'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Task not deleted</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleteRecord.isPending} onClick={(event) => { event.preventDefault(); if (deleteId) { setDeleteError(null); deleteRecord.mutate(deleteId); } }}>
              {deleteRecord.isPending ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
