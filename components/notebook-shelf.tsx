"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  CreditCard,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function NotebookShelf({ name, email }: { name: string; email: string }) {
  const [query, setQuery] = useState("");
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#f7f8f4] text-zinc-950">
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-[#f7f8f4]/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center gap-5 px-5 lg:px-8">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-zinc-950 text-sm font-bold text-[#c7f36a]">N</span>
            <span className="hidden font-semibold tracking-tight sm:block">Notebook AI</span>
          </Link>

          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <label className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search notebooks"
                className="h-10 w-[min(28vw,280px)] rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-zinc-400 focus:ring-3 focus:ring-zinc-950/5"
              />
            </label>
            <button type="button" className="h-10 shrink-0 rounded-xl bg-zinc-950 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 sm:px-4">
              <Plus className="mr-1.5 inline size-4" />
              <span className="hidden sm:inline">Create Notebook</span>
              <span className="sm:hidden">Create</span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-1 rounded-full outline-none">
                <Avatar size="lg" className="size-10">
                  <AvatarFallback className="bg-[#dff3ad] font-semibold text-zinc-900">{initials || "N"}</AvatarFallback>
                </Avatar>
                <ChevronDown className="size-4 text-zinc-500" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-56 rounded-xl bg-white p-1.5">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-semibold">{name}</p>
                  <p className="truncate text-xs text-zinc-500">{email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 rounded-lg px-2.5 py-2"><Settings />Settings</DropdownMenuItem>
                <DropdownMenuItem className="gap-2 rounded-lg px-2.5 py-2"><CreditCard />Pricing &amp; Billing</DropdownMenuItem>
                <DropdownMenuItem className="gap-2 rounded-lg px-2.5 py-2"><Sparkles />What&apos;s New</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="p-0">
                  <form action="/api/auth/sign-out" method="post" className="w-full">
                    <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-red-600">
                      <LogOut />Sign Out
                    </button>
                  </form>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-10 lg:px-8 lg:py-14">
        <section className="mb-10">
          <p className="text-sm font-medium text-emerald-700">Notebook shelf</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">Good to see you, {name}</h1>
          <p className="mt-2 text-sm text-zinc-500">Pick up where you left off or start a fresh page.</p>
        </section>

        <label className="relative mb-6 block md:hidden">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search notebooks"
            className="h-11 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-zinc-400"
          />
        </label>

        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {query ? (
            <div className="grid min-h-[420px] place-items-center px-6 text-center">
              <div>
                <p className="text-lg font-semibold">No notebooks found</p>
                <p className="mt-2 text-sm text-zinc-500">No notebooks match “{query}”.</p>
              </div>
            </div>
          ) : (
            <div className="grid min-h-[420px] place-items-center px-6 py-16 text-center">
              <div className="max-w-md">
                <div className="mx-auto grid size-16 place-items-center rounded-2xl border border-zinc-200 bg-[#f7f8f4] text-zinc-700">
                  <span className="relative grid size-9 place-items-center rounded-lg bg-zinc-950 text-[#c7f36a]">
                    N
                    <span className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full border-2 border-white bg-[#c7f36a] text-zinc-950">
                      <Plus className="size-3" />
                    </span>
                  </span>
                </div>
                <h2 className="mt-6 text-2xl font-semibold tracking-tight">Create your first notebook</h2>
                <p className="mt-3 text-sm leading-6 text-zinc-500">
                  Capture ideas, organize your notes, and start building a space for your thinking.
                </p>
                <button type="button" className="mt-6 h-11 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800">
                  <Plus className="mr-1.5 inline size-4" />
                  Create Notebook
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
