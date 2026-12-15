import { Menu, Search, Bell, Moon, Sun, Calendar, CheckSquare, FileText, Share2, Syringe, AlertTriangle, ChevronDown, LogOut } from 'lucide-react';
import { resetMockDatabase } from '@/mock/server';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useTheme } from 'next-themes';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { formatDistanceToNow } from 'date-fns';
import { useState } from 'react';
import { useStaffAccess } from '@/lib/staff-access';

interface Notification {
  id: number;
  title: string;
  message: string;
  type: 'appointment' | 'task' | 'test-result' | 'injection' | 'low-stock' | 'referral' | 'system';
  priority: 'low' | 'normal' | 'high' | 'critical';
  isRead: boolean;
  actionUrl?: string;
  patientName?: string;
  createdAt: string;
}

const typeIcons = {
  appointment: Calendar,
  task: CheckSquare,
  'test-result': FileText,
  referral: Share2,
  injection: Syringe,
  'low-stock': AlertTriangle,
  system: Bell,
};

const typeBadgeColors = {
  appointment: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  task: 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300',
  'test-result': 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300',
  injection: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
  'low-stock': 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300',
  referral: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  system: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
};

export function Header({ toggleSidebar }: { toggleSidebar: () => void }) {
  const { staff, canAccessDepartment } = useStaffAccess();
  const { theme, setTheme } = useTheme();
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [departmentPickerOpen, setDepartmentPickerOpen] = useState(false);

  const getActiveModule = (loc: string) => {
    if (loc.startsWith('/research')) return 'research';
    if (['/invoices', '/inventory', '/accounts', '/audit-logs', '/notifications', '/roles', '/settings'].some(path => loc.startsWith(path))) return 'admin';
    return 'clinical';
  };
  const activeModule = getActiveModule(location);

  const { data: notificationsData, isError: notificationsError } = useQuery<unknown>({
    queryKey: ['notifications', 'unread'],
    enabled: !staff.isDemo,
    queryFn: async () => {
      const response = await fetch('/api/notifications?unreadOnly=true&limit=10');
      if (!response.ok) {
        throw new Error(`Unable to load notifications (${response.status})`);
      }

      const data: unknown = await response.json();
      return data;
    },
    refetchInterval: 30000,
  });
  const notifications: Notification[] =
    !notificationsError && Array.isArray(notificationsData)
      ? notificationsData as Notification[]
      : [];

  const markAllReadMutation = useMutation({
    mutationFn: () => fetch('/api/notifications/mark-all-read', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
    }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) => fetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
    }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const displayNotifications = notifications.slice(0, 8);

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.isRead) {
      markReadMutation.mutate(notification.id);
    }
    if (notification.actionUrl) {
      setLocation(notification.actionUrl);
      setPopoverOpen(false);
    }
  };

  const handleSignOut = () => {
    queryClient.clear();
    window.location.assign(import.meta.env.BASE_URL);
  };

  const handleResetDemo = () => {
    resetMockDatabase();
    queryClient.clear();
    window.location.reload();
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-x-4 border-b bg-background px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8">
      <Button
        data-testid="button-toggle-sidebar"
        variant="ghost"
        size="icon"
        className="-m-2.5 p-2.5 md:hidden"
        onClick={toggleSidebar}
      >
        <span className="sr-only">Open sidebar</span>
        <Menu className="h-5 w-5" aria-hidden="true" />
      </Button>

      <div className="flex flex-1 gap-x-4 self-stretch lg:gap-x-6">
        {!staff.isDemo ? <form className="relative flex flex-1" action="#" method="GET">
          <label htmlFor="search-field" className="sr-only">
            Search patients or ID
          </label>
          <Search
            className="pointer-events-none absolute inset-y-0 left-0 h-full w-5 text-muted-foreground ml-2"
            aria-hidden="true"
          />
          <Input
            id="search-field"
            data-testid="input-global-search"
            className="block h-full w-full border-0 py-0 pl-10 pr-0 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 sm:text-sm bg-transparent shadow-none"
            placeholder="Search patients, ID, or phone..."
            type="search"
            name="search"
          />
        </form> : <div className="flex flex-1 items-center text-xs font-bold uppercase tracking-wider text-amber-900" data-testid="status-demo-identity">DEMO / UAT · {staff.name} · No clinical authority</div>}
        <div className="flex items-center gap-x-4 lg:gap-x-6">
           {!staff.isDemo && activeModule === 'clinical' && ['rheumatology', 'oncology', 'nephrology'].some(d => canAccessDepartment(d)) && (
            <div className="relative hidden md:block">
              <Button data-testid="button-department-picker" variant="ghost" className="h-9 gap-2 px-2 text-sm" onClick={() => setDepartmentPickerOpen((open) => !open)} aria-expanded={departmentPickerOpen} aria-label="Show department switcher">
                <span className="text-xs text-muted-foreground">Department</span>
                <span className="font-medium">{location.startsWith('/oncology') ? 'Oncology' : location.startsWith('/nephrology') ? 'Nephrology' : 'Rheumatology'}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${departmentPickerOpen ? 'rotate-180' : ''}`} />
              </Button>
              {departmentPickerOpen && (
                <div className="absolute right-0 top-11 z-50 w-48 rounded-md border bg-background p-2 shadow-lg">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Switch department</p>
                  {[
                    ['/rheumatology', 'Rheumatology'],
                    ['/oncology', 'Oncology'],
                    ['/nephrology', 'Nephrology'],
                  ].filter(([href]) => canAccessDepartment(href.slice(1))).map(([href, label]) => (
                    <button data-testid={`button-dept-${label.toLowerCase()}`} key={href} className="block w-full rounded px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => { setLocation(href); setDepartmentPickerOpen(false); }}>{label}</button>
                  ))}
                </div>
              )}
            </div>
          )}
           {!staff.isDemo && <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
            <PopoverTrigger asChild>
              <Button data-testid="button-notifications" variant="ghost" size="icon" className="-m-2.5 p-2.5 text-muted-foreground relative">
                <span className="sr-only">View notifications</span>
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <Badge 
                    className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs bg-red-500 text-white border-2 border-background"
                  >
                    {unreadCount}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-96 p-0" align="end">
              <div className="flex items-center justify-between p-4 border-b">
                <h3 className="font-semibold">Notifications</h3>
                {unreadCount > 0 && (
                  <Button 
                    data-testid="button-mark-all-read"
                    variant="ghost" 
                    size="sm"
                    onClick={() => markAllReadMutation.mutate()}
                    disabled={markAllReadMutation.isPending}
                  >
                    Mark all as read
                  </Button>
                )}
              </div>
              <ScrollArea className="h-[400px]">
                {displayNotifications.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <Bell className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No new notifications</p>
                  </div>
                ) : (
                  <div className="divide-y">
                    {displayNotifications.map((notification) => {
                      const Icon = typeIcons[notification.type];
                      return (
                        <div
                          key={notification.id}
                          data-testid={`item-notification-${notification.id}`}
                          className={`p-4 hover:bg-muted/50 cursor-pointer transition-colors ${
                            !notification.isRead ? 'bg-primary/5' : ''
                          }`}
                          onClick={() => handleNotificationClick(notification)}
                        >
                          <div className="flex gap-3">
                            <div className="flex-shrink-0">
                              <Icon className="h-5 w-5 text-muted-foreground" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <p className={`text-sm ${!notification.isRead ? 'font-semibold' : 'font-normal'}`}>
                                  {notification.title}
                                </p>
                                <Badge className={`text-xs ${typeBadgeColors[notification.type]}`}>
                                  {notification.type}
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2 mb-1">
                                {notification.message.length > 60 
                                  ? notification.message.slice(0, 60) + '...' 
                                  : notification.message}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
              <div className="p-3 border-t">
                <Button 
                  data-testid="button-view-all-notifications"
                  variant="ghost" 
                  className="w-full justify-center text-sm"
                  onClick={() => {
                    setLocation('/notifications');
                    setPopoverOpen(false);
                  }}
                >
                  View all notifications
                </Button>
              </div>
            </PopoverContent>
           </Popover>}

          <Button 
            data-testid="button-toggle-theme"
            variant="ghost" 
            size="icon" 
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </Button>

          <div className="hidden lg:block lg:h-6 lg:w-px lg:bg-border" aria-hidden="true" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label="Open account menu"
                data-testid="button-account-menu"
              >
                <Avatar className="h-8 w-8 cursor-pointer border border-border" data-testid="avatar-user-profile">
                  <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                    {staff.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'Dr'}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>
                <span className="block truncate">{staff.name}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">{staff.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
               {!staff.isDemo && (staff.role === 'doctor' || staff.role === 'admin') && (
                <DropdownMenuItem asChild>
                  <a href={`${import.meta.env.BASE_URL}doctor-profile`} className="cursor-pointer">Doctor profile & chamber</a>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="cursor-pointer" onClick={handleResetDemo} data-testid="button-reset-demo">
                Reset demo data
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer gap-2 text-destructive focus:text-destructive"
                onClick={handleSignOut}
                data-testid="button-sign-out"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
