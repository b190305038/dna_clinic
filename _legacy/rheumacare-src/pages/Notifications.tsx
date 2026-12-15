import { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar, CheckSquare, FileText, Share2, Syringe, AlertTriangle, Bell, Trash2, ExternalLink } from 'lucide-react';
import { useLocation } from 'wouter';
import { formatDistanceToNow, isToday, isThisWeek } from 'date-fns';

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

const priorityColors = {
  low: 'border-l-4 border-l-muted',
  normal: 'border-l-4 border-l-border',
  high: 'border-l-4 border-l-orange-500',
  critical: 'border-l-4 border-l-red-500',
};

export default function Notifications() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [filterTab, setFilterTab] = useState('all');

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: ['notifications'],
    queryFn: () => fetch('/api/notifications').then(r => r.json()),
    refetchInterval: 30000,
  });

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

  const deleteMutation = useMutation({
    mutationFn: (id: number) => fetch(`/api/notifications/${id}`, {
      method: 'DELETE',
    }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const filteredNotifications = useMemo(() => {
    if (filterTab === 'all') return notifications;
    if (filterTab === 'unread') return notifications.filter(n => !n.isRead);
    return notifications.filter(n => n.type === filterTab);
  }, [notifications, filterTab]);

  const groupedNotifications = useMemo(() => {
    const today: Notification[] = [];
    const thisWeek: Notification[] = [];
    const earlier: Notification[] = [];

    filteredNotifications.forEach(notification => {
      const date = new Date(notification.createdAt);
      if (isToday(date)) {
        today.push(notification);
      } else if (isThisWeek(date, { weekStartsOn: 1 })) {
        thisWeek.push(notification);
      } else {
        earlier.push(notification);
      }
    });

    return { today, thisWeek, earlier };
  }, [filteredNotifications]);

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const typeCounters = useMemo(() => {
    const counts: Record<string, number> = {};
    notifications.forEach(n => {
      counts[n.type] = (counts[n.type] || 0) + 1;
    });
    return counts;
  }, [notifications]);

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.isRead) {
      markReadMutation.mutate(notification.id);
    }
  };

  const handleGoTo = (notification: Notification) => {
    if (notification.actionUrl) {
      if (!notification.isRead) {
        markReadMutation.mutate(notification.id);
      }
      setLocation(notification.actionUrl);
    }
  };

  const NotificationCard = ({ notification }: { notification: Notification }) => {
    const Icon = typeIcons[notification.type];
    
    return (
      <Card 
        className={`${priorityColors[notification.priority]} ${!notification.isRead ? 'bg-primary/5' : ''} transition-all hover:shadow-md`}
      >
        <CardContent className="p-4">
          <div className="flex gap-4">
            <div className="flex-shrink-0">
              <div className={`p-2 rounded-lg ${!notification.isRead ? 'bg-primary/10' : 'bg-muted'}`}>
                <Icon className="h-5 w-5 text-primary" />
              </div>
            </div>
            
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2 mb-2">
                <h3 className={`text-sm ${!notification.isRead ? 'font-bold' : 'font-medium'}`}>
                  {notification.title}
                </h3>
                <div className="flex gap-2">
                  <Badge variant="outline" className="text-xs shrink-0">
                    {notification.type}
                  </Badge>
                  {notification.priority === 'critical' && (
                    <Badge className="bg-red-500 text-white text-xs">Critical</Badge>
                  )}
                  {notification.priority === 'high' && (
                    <Badge className="bg-orange-500 text-white text-xs">High</Badge>
                  )}
                </div>
              </div>
              
              <p className="text-sm text-muted-foreground mb-2">{notification.message}</p>
              
              {notification.patientName && (
                <p className="text-xs text-muted-foreground mb-2">
                  Patient: <span className="font-medium">{notification.patientName}</span>
                </p>
              )}
              
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                </p>
                
                <div className="flex gap-2">
                  {notification.actionUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleGoTo(notification)}
                    >
                      <ExternalLink className="h-3 w-3 mr-1" />
                      Go to
                    </Button>
                  )}
                  {!notification.isRead && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markReadMutation.mutate(notification.id)}
                    >
                      Mark read
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteMutation.mutate(notification.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  const NotificationGroup = ({ title, notifications }: { title: string; notifications: Notification[] }) => {
    if (notifications.length === 0) return null;
    
    return (
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-muted-foreground">{title}</h2>
        <div className="space-y-3">
          {notifications.map(notification => (
            <NotificationCard key={notification.id} notification={notification} />
          ))}
        </div>
      </div>
    );
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
              Notifications
              {unreadCount > 0 && (
                <Badge className="bg-red-500 text-white">
                  {unreadCount} unread
                </Badge>
              )}
            </h1>
            <p className="text-muted-foreground mt-1">System-wide alerts and updates</p>
          </div>
          {unreadCount > 0 && (
            <Button onClick={() => markAllReadMutation.mutate()} disabled={markAllReadMutation.isPending}>
              Mark All Read
            </Button>
          )}
        </div>

        <Tabs value={filterTab} onValueChange={setFilterTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4 lg:grid-cols-9">
            <TabsTrigger value="all">All ({notifications.length})</TabsTrigger>
            <TabsTrigger value="unread">Unread ({unreadCount})</TabsTrigger>
            <TabsTrigger value="appointment">Appointment ({typeCounters.appointment || 0})</TabsTrigger>
            <TabsTrigger value="task">Task ({typeCounters.task || 0})</TabsTrigger>
            <TabsTrigger value="test-result">Test Result ({typeCounters['test-result'] || 0})</TabsTrigger>
            <TabsTrigger value="referral">Referral ({typeCounters.referral || 0})</TabsTrigger>
            <TabsTrigger value="injection">Injection ({typeCounters.injection || 0})</TabsTrigger>
            <TabsTrigger value="low-stock">Low Stock ({typeCounters['low-stock'] || 0})</TabsTrigger>
            <TabsTrigger value="system">System ({typeCounters.system || 0})</TabsTrigger>
          </TabsList>
        </Tabs>

        {filteredNotifications.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <div className="h-20 w-20 bg-primary/10 rounded-full flex items-center justify-center mb-6">
                <Bell className="h-10 w-10 text-primary" />
              </div>
              <h2 className="text-xl font-semibold mb-2">No notifications found</h2>
              <p className="text-muted-foreground max-w-md">
                {filterTab === 'unread' 
                  ? "You're all caught up! No unread notifications."
                  : "There are no notifications matching your selected filter."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-8">
            <NotificationGroup title="Today" notifications={groupedNotifications.today} />
            <NotificationGroup title="This Week" notifications={groupedNotifications.thisWeek} />
            <NotificationGroup title="Earlier" notifications={groupedNotifications.earlier} />
          </div>
        )}
      </div>
    </MainLayout>
  );
}
