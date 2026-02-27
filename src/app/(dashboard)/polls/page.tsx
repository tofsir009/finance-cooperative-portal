'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Vote, Plus, Loader2, Check, X, Pencil, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Poll {
  id: string;
  title: string;
  description: string;
  pollType: string;
  decisionCategory: string;
  status: string;
  options: string;
  endDate: Date;
  resultPercentage: number | null;
  winningOption: string | null;
  thresholdPass: number;
  thresholdFail: number;
  _count?: { votes: number };
  totalEligibleMembers?: number;
}

const initialPollForm = {
  title: '',
  description: '',
  pollType: 'PUBLIC' as 'PUBLIC' | 'ANONYMOUS',
  decisionCategory: 'GENERAL',
  options: ['Yes', 'No'],
  endDate: '',
  thresholdPass: '60',
  thresholdFail: '50',
};

export default function PollsPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [polls, setPolls] = useState<Poll[]>([]);
  const [loading, setLoading] = useState(true);
  const [voteDialogOpen, setVoteDialogOpen] = useState(false);
  const [selectedPoll, setSelectedPoll] = useState<Poll | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [pollForm, setPollForm] = useState(initialPollForm);
  const [submitting, setSubmitting] = useState(false);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingPollId, setEditingPollId] = useState<string | null>(null);

  const role = session?.user?.role || 'MEMBER';
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';

  useEffect(() => { fetchPolls(); }, []);

  const fetchPolls = async () => {
    try {
      const res = await fetch('/api/polls');
      const data = await res.json();
      if (data.success) setPolls(data.data);
    } catch { console.error('Failed to fetch polls'); }
    finally { setLoading(false); }
  };

  const handleCreatePoll = async () => {
    if (!pollForm.title || !pollForm.endDate || pollForm.options.filter(Boolean).length < 2) {
      toast({ title: 'Title, end date and at least 2 options required', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pollForm,
          options: pollForm.options.filter(Boolean),
          thresholdPass: Number(pollForm.thresholdPass),
          thresholdFail: Number(pollForm.thresholdFail),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Poll created successfully' });
        setCreateDialogOpen(false);
        setPollForm(initialPollForm);
        fetchPolls();
      } else {
        toast({ title: data.error || 'Failed to create poll', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to create poll', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleEditPoll = async () => {
    if (!editingPollId || !pollForm.title) {
      toast({ title: 'Title is required', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/polls/${editingPollId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: pollForm.title,
          description: pollForm.description,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Poll updated successfully' });
        setEditDialogOpen(false);
        setEditingPollId(null);
        setPollForm(initialPollForm);
        fetchPolls();
      } else {
        toast({ title: data.error || 'Failed to update poll', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to update poll', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleDeletePoll = async (id: string) => {
    if (!confirm('Are you sure you want to delete this poll?')) return;
    try {
      const res = await fetch(`/api/polls/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Poll deleted successfully' });
        fetchPolls();
      } else {
        toast({ title: data.error || 'Failed to delete poll', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to delete poll', variant: 'destructive' }); }
  };

  const openEditDialog = (poll: Poll) => {
    setEditingPollId(poll.id);
    setPollForm({
      ...initialPollForm,
      title: poll.title,
      description: poll.description,
    });
    setEditDialogOpen(true);
  };


  const handleVote = async () => {
    if (!selectedPoll || !selectedOption) return;
    try {
      const res = await fetch(`/api/polls/${selectedPoll.id}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option: selectedOption }),
      });
      const data = await res.json();
      if (data.success) {
        fetchPolls();
        setVoteDialogOpen(false);
        setSelectedPoll(null);
        setSelectedOption(null);
        toast({ title: 'Vote submitted' });
      } else {
        toast({ title: data.error || 'Failed to vote', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to vote', variant: 'destructive' }); }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      ACTIVE: 'default', CLOSED: 'secondary', PASSED: 'default',
      FAILED: 'destructive', MANAGEMENT_DECISION: 'outline',
    };
    return <Badge variant={variants[status] || 'outline'}>{status.replace('_', ' ')}</Badge>;
  };

  const activePolls = polls.filter((p) => p.status === 'ACTIVE');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Polls</h1>
          <p className="text-muted-foreground">Participate in organization decisions</p>
        </div>
        {isAdmin && (
          <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="h-4 w-4" />Create Poll</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Create Poll</DialogTitle></DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Title *</Label>
                  <Input placeholder="Poll title" value={pollForm.title}
                    onChange={(e) => setPollForm({ ...pollForm, title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea placeholder="Optional description" value={pollForm.description}
                    onChange={(e) => setPollForm({ ...pollForm, description: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Poll Type</Label>
                    <Select value={pollForm.pollType} onValueChange={(v: 'PUBLIC' | 'ANONYMOUS') => setPollForm({ ...pollForm, pollType: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PUBLIC">Public</SelectItem>
                        <SelectItem value="ANONYMOUS">Anonymous</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Category</Label>
                    <Select value={pollForm.decisionCategory} onValueChange={(v) => setPollForm({ ...pollForm, decisionCategory: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="GENERAL">General</SelectItem>
                        <SelectItem value="POLICY">Policy</SelectItem>
                        <SelectItem value="NEW_MEMBER">New Member</SelectItem>
                        <SelectItem value="INVESTMENT_APPROVAL">Investment</SelectItem>
                        <SelectItem value="DISSOLUTION">Dissolution</SelectItem>
                        <SelectItem value="OTHER">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Options * (min 2)</Label>
                  {pollForm.options.map((opt, idx) => (
                    <div key={idx} className="flex gap-2">
                      <Input placeholder={`Option ${idx + 1}`} value={opt}
                        onChange={(e) => {
                          const opts = [...pollForm.options];
                          opts[idx] = e.target.value;
                          setPollForm({ ...pollForm, options: opts });
                        }} />
                      {pollForm.options.length > 2 && (
                        <Button variant="ghost" size="icon"
                          onClick={() => setPollForm({ ...pollForm, options: pollForm.options.filter((_, i) => i !== idx) })}>
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                  {pollForm.options.length < 6 && (
                    <Button variant="outline" size="sm"
                      onClick={() => setPollForm({ ...pollForm, options: [...pollForm.options, ''] })}>
                      Add Option
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Pass Threshold %</Label>
                    <Input type="number" min="1" max="100" value={pollForm.thresholdPass}
                      onChange={(e) => setPollForm({ ...pollForm, thresholdPass: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>End Date *</Label>
                    <Input type="date" value={pollForm.endDate}
                      onChange={(e) => setPollForm({ ...pollForm, endDate: e.target.value })} />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
                  <Button onClick={handleCreatePoll} disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}

        {isSuperAdmin && (
          <Dialog open={editDialogOpen} onOpenChange={(open) => {
            setEditDialogOpen(open);
            if (!open) { setEditingPollId(null); setPollForm(initialPollForm); }
          }}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Edit Poll</DialogTitle></DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label>Title *</Label>
                  <Input placeholder="Poll title" value={pollForm.title}
                    onChange={(e) => setPollForm({ ...pollForm, title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea placeholder="Optional description" value={pollForm.description}
                    onChange={(e) => setPollForm({ ...pollForm, description: e.target.value })} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancel</Button>
                  <Button onClick={handleEditPoll} disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Changes
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Polls</CardTitle>
            <Vote className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{activePolls.length}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Polls</CardTitle>
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{polls.length}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Passed</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {polls.filter((p) => p.status === 'PASSED').length}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {loading ? (
          <div className="col-span-2 flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : polls.length === 0 ? (
          <div className="col-span-2 flex items-center justify-center py-12 text-muted-foreground">
            No polls yet
          </div>
        ) : (
          polls.map((poll) => {
            const options: string[] = JSON.parse(poll.options);
            return (
              <Card key={poll.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-lg">{poll.title}</CardTitle>
                      {poll.description && (
                        <CardDescription className="mt-1">{poll.description}</CardDescription>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(poll.status)}
                        {isSuperAdmin && (
                          <div className="flex gap-1 ml-2">
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.preventDefault(); openEditDialog(poll); }}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={(e) => { e.preventDefault(); handleDeletePoll(poll.id); }}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                      <Badge variant="outline">{poll.pollType}</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {options.map((option, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className={poll.winningOption === option ? 'font-semibold text-green-600' : ''}>{option}</span>
                          {poll.resultPercentage != null && poll.winningOption === option && (
                            <span className="text-green-600">{Math.round(poll.resultPercentage)}%</span>
                          )}
                        </div>
                        <Progress
                          value={poll.winningOption === option ? (poll.resultPercentage || 0) : 0}
                          className="h-2"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <div className="text-sm text-muted-foreground space-y-1">
                      <p>Ends: {new Date(poll.endDate).toLocaleDateString()}</p>
                      {poll._count && (
                        <p className="flex items-center gap-1">
                          <span>{poll._count.votes} vote(s)</span>
                          {poll.totalEligibleMembers && (
                            <span className={`font-medium ${((poll._count.votes / poll.totalEligibleMembers) * 100) >= 90 ? 'text-green-600' : 'text-orange-500'}`}>
                              ({Math.round((poll._count.votes / poll.totalEligibleMembers) * 100)}% participation)
                            </span>
                          )}
                        </p>
                      )}
                      {poll.status === 'ACTIVE' && poll._count && poll.totalEligibleMembers && ((poll._count.votes / poll.totalEligibleMembers) * 100) < 90 && (
                        <p className="text-xs text-orange-500">90% participation needed to close</p>
                      )}
                    </div>
                    {poll.status === 'ACTIVE' && role !== 'SUPER_ADMIN' && (
                      <Button size="sm" onClick={() => { setSelectedPoll(poll); setVoteDialogOpen(true); }}>
                        Vote
                      </Button>
                    )}
                    {poll.status === 'ACTIVE' && role === 'SUPER_ADMIN' && (
                      <Badge variant="outline" className="text-xs">Admin — no vote</Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Vote Dialog */}
      <Dialog open={voteDialogOpen} onOpenChange={setVoteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedPoll?.title}</DialogTitle>
            <DialogDescription>Select your vote</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {selectedPoll && JSON.parse(selectedPoll.options).map((option: string, idx: number) => (
              <Button key={idx} variant={selectedOption === option ? 'default' : 'outline'}
                className="w-full justify-start" onClick={() => setSelectedOption(option)}>
                {selectedOption === option && <Check className="mr-2 h-4 w-4" />}
                {option}
              </Button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVoteDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleVote} disabled={!selectedOption}>Submit Vote</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
