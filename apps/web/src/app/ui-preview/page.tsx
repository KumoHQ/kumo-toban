"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;

const badgeVariants = [
  "default",
  "secondary",
  "destructive",
  "outline",
  "ghost",
  "link",
] as const;

const lozengeAppearances = [
  "default",
  "inprogress",
  "success",
  "removed",
  "moved",
  "new",
] as const;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-muted-foreground mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function UiPreviewPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 p-8">
      <h1 className="text-2xl font-semibold">UI Preview</h1>

      {/* 1. Buttons */}
      <Section title="Buttons">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {buttonVariants.map((variant) => (
              <Button key={variant} variant={variant}>
                {variant}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="xs">xs</Button>
            <Button size="sm">sm</Button>
            <Button size="default">default</Button>
            <Button size="lg">lg</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled>disabled</Button>
          </div>
        </div>
      </Section>

      {/* 2. Badges */}
      <Section title="Badges">
        <div className="flex flex-wrap items-center gap-3">
          {badgeVariants.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </div>
      </Section>

      {/* 3. Lozenge */}
      <Section title="Lozenge">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {lozengeAppearances.map((appearance) => (
              <Lozenge key={appearance} appearance={appearance}>
                {appearance}
              </Lozenge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {lozengeAppearances.map((appearance) => (
              <Lozenge key={appearance} appearance={appearance} isBold>
                {appearance}
              </Lozenge>
            ))}
          </div>
        </div>
      </Section>

      {/* 4. Spinner */}
      <Section title="Spinner">
        <div className="flex flex-wrap items-center gap-3">
          <Spinner size="small" />
          <Spinner size="medium" />
          <Spinner size="large" />
        </div>
      </Section>

      {/* 5. Form */}
      <Section title="Form">
        <div className="flex flex-col gap-5 max-w-sm">
          <div className="grid gap-2">
            <Label htmlFor="preview-input">Name</Label>
            <Input id="preview-input" placeholder="Enter your name" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="preview-textarea">Description</Label>
            <Textarea id="preview-textarea" placeholder="Enter a description" />
          </div>
          <Label className="gap-2">
            <Checkbox />
            Accept terms and conditions
          </Label>
          <div className="grid gap-2">
            <Label>Fruit</Label>
            <Select defaultValue="apple">
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="apple" label="Apple">
                  Apple
                </SelectItem>
                <SelectItem value="banana" label="Banana">
                  Banana
                </SelectItem>
                <SelectItem value="cherry" label="Cherry">
                  Cherry
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Section>

      {/* 6. Overlays */}
      <Section title="Overlays">
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="outline">Open Dialog</Button>} />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Dialog title</DialogTitle>
                <DialogDescription>
                  This is a sample dialog body line for visual QA.
                </DialogDescription>
              </DialogHeader>
            </DialogContent>
          </Dialog>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline">Open Menu</Button>}
            />
            <DropdownMenuContent>
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem>Edit</DropdownMenuItem>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Popover>
            <PopoverTrigger render={<Button variant="outline">Open Popover</Button>} />
            <PopoverContent>
              This is some popover content for visual QA.
            </PopoverContent>
          </Popover>

          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger render={<Button variant="outline">Hover me</Button>} />
              <TooltipContent>Tooltip content</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </Section>

      {/* 7. Tabs */}
      <Section title="Tabs">
        <div className="space-y-6">
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <TabsContent value="overview">Overview panel content.</TabsContent>
            <TabsContent value="activity">Activity panel content.</TabsContent>
          </Tabs>

          <Tabs defaultValue="overview">
            <TabsList variant="line">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <TabsContent value="overview">
              Overview panel content (line variant).
            </TabsContent>
            <TabsContent value="activity">
              Activity panel content (line variant).
            </TabsContent>
          </Tabs>
        </div>
      </Section>

      {/* 8. Card */}
      <Section title="Card">
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Card title</CardTitle>
            <CardDescription>A short card description.</CardDescription>
          </CardHeader>
          <CardContent>This is the card body content.</CardContent>
        </Card>
      </Section>

      {/* 9. Table */}
      <Section title="Table">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Alice Anderson</TableCell>
              <TableCell>Engineer</TableCell>
              <TableCell>
                <Lozenge appearance="success" isBold>
                  Active
                </Lozenge>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Bob Brown</TableCell>
              <TableCell>Designer</TableCell>
              <TableCell>
                <Lozenge appearance="inprogress" isBold>
                  Pending
                </Lozenge>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      {/* 10. Avatar */}
      <Section title="Avatar">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar>
            <AvatarFallback>AA</AvatarFallback>
          </Avatar>
          <Avatar>
            <AvatarFallback>BB</AvatarFallback>
          </Avatar>
          <Avatar size="lg">
            <AvatarFallback>CC</AvatarFallback>
          </Avatar>
        </div>
      </Section>

      {/* 11. Skeleton */}
      <Section title="Skeleton">
        <div className="flex flex-col gap-3 max-w-sm">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </Section>
    </div>
  );
}
