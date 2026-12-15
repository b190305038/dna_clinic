import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Plus, Pencil, Trash2, Shield, Users, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Link } from 'wouter';

interface Permission {
  id: number;
  key: string;
  label: string;
  group: string;
}

interface Role {
  id: number;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount?: number;
}

interface UserRole {
  id: number;
  userId: number;
  roleId: number;
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  role: Role;
}

interface User {
  id: number;
  name: string;
  email: string;
  role: string;
}

export default function RolesAccess() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('roles');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [roleToDelete, setRoleToDelete] = useState<Role | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    permissions: [] as string[],
  });

  const { data: roles = [] } = useQuery<Role[]>({
    queryKey: ['roles'],
    queryFn: () => fetch('/api/roles').then(r => r.json()),
  });

  const { data: permissions = [] } = useQuery<Permission[]>({
    queryKey: ['permissions'],
    queryFn: () => fetch('/api/permissions').then(r => r.json()),
  });

  const { data: userRoles = [] } = useQuery<UserRole[]>({
    queryKey: ['user-roles'],
    queryFn: () => fetch('/api/user-roles').then(r => r.json()),
  });

  const { data: users = [] } = useQuery<User[]>({
    queryKey: ['users'],
    queryFn: () => fetch('/api/users').then(r => r.json()),
  });

  const createRoleMutation = useMutation({
    mutationFn: (data: typeof formData) => fetch('/api/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setSheetOpen(false);
      resetForm();
      toast({ title: 'Role created successfully' });
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: typeof formData }) => 
      fetch(`/api/roles/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setSheetOpen(false);
      resetForm();
      toast({ title: 'Role updated successfully' });
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: number) => fetch(`/api/roles/${id}`, { method: 'DELETE' }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setDeleteDialogOpen(false);
      setRoleToDelete(null);
      toast({ title: 'Role deleted successfully' });
    },
  });

  const updateUserRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: number; roleId: number }) =>
      fetch(`/api/user-roles/${userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId }),
      }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-roles'] });
      toast({ title: 'User role updated successfully' });
    },
  });

  const removeUserRoleMutation = useMutation({
    mutationFn: (userId: number) => fetch(`/api/user-roles/${userId}`, { method: 'DELETE' }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-roles'] });
      toast({ title: 'User role removed successfully' });
    },
  });

  const resetForm = () => {
    setFormData({ name: '', description: '', permissions: [] });
    setEditingRole(null);
  };

  const handleEditRole = (role: Role) => {
    setEditingRole(role);
    setFormData({
      name: role.name,
      description: role.description,
      permissions: role.permissions,
    });
    setSheetOpen(true);
  };

  const handleDeleteRole = (role: Role) => {
    setRoleToDelete(role);
    setDeleteDialogOpen(true);
  };

  const handleSubmit = () => {
    if (editingRole) {
      updateRoleMutation.mutate({ id: editingRole.id, data: formData });
    } else {
      createRoleMutation.mutate(formData);
    }
  };

  const togglePermission = (permissionKey: string) => {
    setFormData(prev => ({
      ...prev,
      permissions: prev.permissions.includes(permissionKey)
        ? prev.permissions.filter(p => p !== permissionKey)
        : [...prev.permissions, permissionKey],
    }));
  };

  const permissionsByGroup = permissions.reduce((acc, permission) => {
    if (!acc[permission.group]) acc[permission.group] = [];
    acc[permission.group].push(permission);
    return acc;
  }, {} as Record<string, Permission[]>);

  const getUserRole = (userId: number) => {
    return userRoles.find(ur => ur.userId === userId);
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Roles & Access Control</h1>
            <p className="text-muted-foreground mt-1">Manage system roles, permissions, and user assignments</p>
          </div>
        </div>
        <Card className="border-blue-200 bg-blue-50/50">
          <CardContent className="flex flex-col gap-2 pt-6 text-sm text-slate-700 sm:flex-row sm:items-center sm:justify-between">
            <span>Create the staff clinic record before assigning its role and permissions.</span>
            <Link href="/settings" className="font-medium text-blue-700 underline underline-offset-4">Open Staff Settings</Link>
          </CardContent>
        </Card>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="roles">Roles</TabsTrigger>
            <TabsTrigger value="permissions">Permissions Matrix</TabsTrigger>
            <TabsTrigger value="assignments">User Assignments</TabsTrigger>
          </TabsList>

          <TabsContent value="roles" className="space-y-4 mt-6">
            <div className="flex justify-end">
              <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetTrigger asChild>
                  <Button onClick={resetForm}>
                    <Plus className="mr-2 h-4 w-4" />
                    New Role
                  </Button>
                </SheetTrigger>
                <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
                  <SheetHeader>
                    <SheetTitle>{editingRole ? 'Edit Role' : 'Create New Role'}</SheetTitle>
                    <SheetDescription>
                      Define the role name, description, and associated permissions.
                    </SheetDescription>
                  </SheetHeader>
                  <div className="space-y-6 mt-6">
                    <div className="space-y-2">
                      <Label htmlFor="name">Role Name</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="e.g., Senior Doctor"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="description">Description</Label>
                      <Textarea
                        id="description"
                        value={formData.description}
                        onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Brief description of this role"
                        rows={3}
                      />
                    </div>
                    <div className="space-y-4">
                      <Label>Permissions</Label>
                      {Object.entries(permissionsByGroup).map(([group, perms]) => (
                        <div key={group} className="space-y-2">
                          <h4 className="text-sm font-semibold text-muted-foreground">{group}</h4>
                          <div className="space-y-2 pl-4">
                            {perms.map(permission => (
                              <div key={permission.id} className="flex items-center space-x-2">
                                <Checkbox
                                  id={`perm-${permission.id}`}
                                  checked={formData.permissions.includes(permission.key)}
                                  onCheckedChange={() => togglePermission(permission.key)}
                                />
                                <label
                                  htmlFor={`perm-${permission.id}`}
                                  className="text-sm cursor-pointer"
                                >
                                  {permission.label}
                                </label>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Button onClick={handleSubmit} disabled={createRoleMutation.isPending || updateRoleMutation.isPending}>
                        {editingRole ? 'Update' : 'Create'} Role
                      </Button>
                      <Button variant="outline" onClick={() => setSheetOpen(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>

            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role Name</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Users</TableHead>
                    <TableHead>System Role</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map(role => (
                    <TableRow key={role.id}>
                      <TableCell className="font-medium">{role.name}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{role.description}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{role.userCount || 0} users</Badge>
                      </TableCell>
                      <TableCell>
                        {role.isSystem && <Badge className="bg-blue-100 text-blue-700">System</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => handleEditRole(role)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {!role.isSystem && (
                            <Button variant="ghost" size="sm" onClick={() => handleDeleteRole(role)}>
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          <TabsContent value="permissions" className="space-y-4 mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Permission Matrix</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-64">Permission</TableHead>
                        {roles.map(role => (
                          <TableHead key={role.id} className="text-center">{role.name}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.entries(permissionsByGroup).map(([group, perms]) => (
                        <>
                          <TableRow key={group} className="bg-muted/50">
                            <TableCell colSpan={roles.length + 1} className="font-semibold">
                              {group}
                            </TableCell>
                          </TableRow>
                          {perms.map(permission => (
                            <TableRow key={permission.id}>
                              <TableCell className="pl-8 text-sm">{permission.label}</TableCell>
                              {roles.map(role => (
                                <TableCell key={role.id} className="text-center">
                                  {role.permissions.includes(permission.key) ? (
                                    <CheckCircle2 className="h-5 w-5 text-green-500 mx-auto" />
                                  ) : (
                                    <XCircle className="h-5 w-5 text-muted-foreground/30 mx-auto" />
                                  )}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="assignments" className="space-y-4 mt-6">
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Job Role</TableHead>
                    <TableHead>System Role</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(user => {
                    const userRole = getUserRole(user.id);
                    return (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">{user.name}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{user.email}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{user.role}</Badge>
                        </TableCell>
                        <TableCell>
                          {userRole ? (
                            <Badge>{userRole.role.name}</Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-500 text-amber-700">
                              <AlertTriangle className="h-3 w-3 mr-1" />
                              No role assigned
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Select
                              value={userRole?.roleId.toString() || ''}
                              onValueChange={(value) => updateUserRoleMutation.mutate({ 
                                userId: user.id, 
                                roleId: Number(value) 
                              })}
                            >
                              <SelectTrigger className="w-40">
                                <SelectValue placeholder="Assign role" />
                              </SelectTrigger>
                              <SelectContent>
                                {roles.map(role => (
                                  <SelectItem key={role.id} value={role.id.toString()}>
                                    {role.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {userRole && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeUserRoleMutation.mutate(user.id)}
                              >
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        </Tabs>

        <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you sure?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete the role "{roleToDelete?.name}". This action cannot be undone.
                Users assigned to this role will lose their permissions.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => roleToDelete && deleteRoleMutation.mutate(roleToDelete.id)}
                className="bg-red-500 hover:bg-red-600"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </MainLayout>
  );
}
