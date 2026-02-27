'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { MessageSquare, Plus, Loader2, Pin, Trash2 } from 'lucide-react';
import Link from 'next/link';

interface Discussion {
  id: string;
  title: string;
  body: string;
  category: string;
  isPinned: boolean;
  isClosed: boolean;
  createdAt: Date;
  createdBy: { nameEnglish: string };
  _count?: { comments: number };
}

const getCategoryBadge = (category: string) => {
  const colors: Record<string, string> = {
    INVESTMENT: 'bg-amber-100 text-amber-800',
    POLICY: 'bg-blue-100 text-blue-800',
    GENERAL: 'bg-green-100 text-green-800',
    ANNOUNCEMENT: 'bg-purple-100 text-purple-800',
  };
  return (
    <span className={`px-2 py-1 rounded-full text-xs font-medium ${colors[category] || colors.GENERAL}`}>
      {category}
    </span>
  );
};

export default function DiscussionsPage() {
  const { data: session } = useSession();
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [loading, setLoading] = useState(true);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newDiscussion, setNewDiscussion] = useState({
    title: '',
    body: '',
    category: 'GENERAL',
  });

  const canCreate = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';
  const isSuperAdmin = session?.user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchDiscussions();
  }, []);

  const fetchDiscussions = async () => {
    try {
      const res = await fetch('/api/discussions');
      const data = await res.json();
      if (data.success) setDiscussions(data.data);
    } catch (error) {
      console.error('Failed to fetch discussions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!newDiscussion.title || !newDiscussion.body) return;

    try {
      const res = await fetch('/api/discussions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newDiscussion),
      });
      
      const data = await res.json();
      if (data.success) {
        fetchDiscussions();
        setAddDialogOpen(false);
        setNewDiscussion({ title: '', body: '', category: 'GENERAL' });
      }
    } catch (error) {
      console.error('Failed to create discussion:', error);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this discussion? This cannot be undone.')) return;
    try {
      const res = await fetch(`/api/discussions/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setDiscussions((prev) => prev.filter((d) => d.id !== id));
      }
    } catch (error) {
      console.error('Failed to delete discussion:', error);
    }
  };

  const pinned = discussions.filter((d) => d.isPinned);
  const others = discussions.filter((d) => !d.isPinned);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Discussions</h1>
          <p className="text-muted-foreground">
            Organization announcements and discussions
          </p>
        </div>
        {canCreate && (
          <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                New Discussion
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Start a Discussion</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Title</Label>
                  <Input
                    placeholder="Discussion title"
                    value={newDiscussion.title}
                    onChange={(e) => setNewDiscussion({ ...newDiscussion, title: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Category</Label>
                  <select
                    className="w-full rounded-md border p-2"
                    value={newDiscussion.category}
                    onChange={(e) => setNewDiscussion({ ...newDiscussion, category: e.target.value })}
                  >
                    <option value="GENERAL">General</option>
                    <option value="INVESTMENT">Investment</option>
                    <option value="POLICY">Policy</option>
                    <option value="ANNOUNCEMENT">Announcement</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Content</Label>
                  <Textarea
                    placeholder="Write your discussion..."
                    rows={5}
                    value={newDiscussion.body}
                    onChange={(e) => setNewDiscussion({ ...newDiscussion, body: e.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleCreate}>Create</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {/* Pinned Discussions */}
          {pinned.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Pin className="h-4 w-4" /> Pinned
              </h2>
              {pinned.map((discussion) => (
                <Card key={discussion.id} className="border-primary/50">
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div>
                        <CardTitle>{discussion.title}</CardTitle>
                        <CardDescription className="mt-1">
                          by {discussion.createdBy.nameEnglish} • {new Date(discussion.createdAt).toLocaleDateString()}
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2">
                        {getCategoryBadge(discussion.category)}
                        {isSuperAdmin && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(discussion.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-muted-foreground line-clamp-2">{discussion.body}</p>
                    <div className="mt-4 flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <MessageSquare className="h-4 w-4" />
                        {discussion._count?.comments || 0} comments
                      </span>
                      {discussion.isClosed && <Badge variant="destructive">Stopped</Badge>}
                      <Link href={`/discussions/${discussion.id}`} className="text-primary underline">
                        Open Thread
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Other Discussions */}
          <div className="space-y-4">
            {pinned.length > 0 && <h2 className="text-lg font-semibold">All Discussions</h2>}
            {others.map((discussion) => (
              <Card key={discussion.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle>{discussion.title}</CardTitle>
                      <CardDescription className="mt-1">
                        by {discussion.createdBy.nameEnglish} • {new Date(discussion.createdAt).toLocaleDateString()}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      {getCategoryBadge(discussion.category)}
                      {isSuperAdmin && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(discussion.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground line-clamp-2">{discussion.body}</p>
                  <div className="mt-4 flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MessageSquare className="h-4 w-4" />
                      {discussion._count?.comments || 0} comments
                    </span>
                    {discussion.isClosed && <Badge variant="destructive">Stopped</Badge>}
                    <Link href={`/discussions/${discussion.id}`} className="text-primary underline">
                      Open Thread
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
