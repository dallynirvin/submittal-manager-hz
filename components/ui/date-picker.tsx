"use client"

import * as React from "react"
import { format } from "date-fns"
import { CalendarIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"

interface DatePickerProps {
  value?: string | Date | null
  onChange: (date: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  required?: boolean
}

// Parse MM/DD/YYYY format to ISO string (YYYY-MM-DD)
function parseMMDDYYYY(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const parts = trimmed.split("/")
  if (parts.length !== 3) return null

  const [monthStr, dayStr, yearStr] = parts
  const month = parseInt(monthStr, 10)
  const day = parseInt(dayStr, 10)
  const year = parseInt(yearStr, 10)

  // Validate ranges
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null
  }

  // Create date and validate it's a real date (handles Feb 30, etc)
  const testDate = new Date(year, month - 1, day)
  if (testDate.getMonth() !== month - 1 || testDate.getDate() !== day) {
    return null
  }

  // Return as ISO string (YYYY-MM-DD)
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

// Format ISO string to MM/DD/YYYY
function formatToMMDDYYYY(isoString: string): string {
  const date = new Date(isoString)
  if (isNaN(date.getTime())) return ""
  const month = date.getMonth() + 1
  const day = date.getDate()
  const year = date.getFullYear()
  return `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`
}

export function DatePicker({
  value,
  onChange,
  placeholder = "MM/DD/YYYY",
  disabled = false,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<"calendar" | "yearGrid">("calendar")
  const [displayMonth, setDisplayMonth] = React.useState<Date>(new Date())
  const [inputValue, setInputValue] = React.useState("")
  const inputRef = React.useRef<HTMLInputElement>(null)

  // Normalize incoming value into a Date (or undefined)
  const dateValue = React.useMemo(() => {
    if (!value) return undefined
    if (value instanceof Date) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = new Date(value)
      return isNaN(parsed.getTime()) ? undefined : parsed
    }
    return undefined
  }, [value])

  // Initialize input value when dateValue changes or when dialog opens
  React.useEffect(() => {
    if (dateValue) {
      setInputValue(formatToMMDDYYYY(value as string))
      setDisplayMonth(new Date(dateValue.getFullYear(), dateValue.getMonth(), 1))
    } else {
      setInputValue("")
    }
  }, [value, open])

  const handleSelect = (date: Date | undefined) => {
    if (!date) return
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    const isoString = `${year}-${month}-${day}`
    onChange(isoString)
    setInputValue(formatToMMDDYYYY(isoString))
    setOpen(false)
    setMode("calendar")
  }

  const handleMonthChange = (month: Date) => {
    setDisplayMonth(month)
  }

  const handleHeaderClick = () => {
    setMode("yearGrid")
  }

  const handlePreviousMonth = () => {
    setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
  }

  const handleNextMonth = () => {
    setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
  }

  // Year grid logic
  const currentYear = displayMonth.getFullYear()
  const currentDecadeStart = Math.floor(currentYear / 10) * 10
  const previousDecadeStart = currentDecadeStart - 10
  const nextDecadeStart = currentDecadeStart + 10

  const handlePreviousDecade = () => {
    setDisplayMonth(new Date(previousDecadeStart, 0, 1))
  }

  const handleNextDecade = () => {
    setDisplayMonth(new Date(nextDecadeStart, 0, 1))
  }

  const handleYearSelect = (year: number) => {
    setDisplayMonth(new Date(year, displayMonth.getMonth(), 1))
    setMode("calendar")
  }

  // Handle manual date entry
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value
    setInputValue(newValue)
  }

  const handleInputBlur = () => {
    if (!inputValue.trim()) {
      // Empty input is allowed
      return
    }

    const parsed = parseMMDDYYYY(inputValue)
    if (parsed) {
      // Valid date
      onChange(parsed)
      setInputValue(formatToMMDDYYYY(parsed))
    } else {
      // Invalid date - revert to last valid value
      if (dateValue) {
        setInputValue(formatToMMDDYYYY(value as string))
      } else {
        setInputValue("")
      }
    }
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      handleInputBlur()
    } else if (e.key === "Escape") {
      e.preventDefault()
      // Revert and close popover
      if (dateValue) {
        setInputValue(formatToMMDDYYYY(value as string))
      } else {
        setInputValue("")
      }
      setOpen(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div className="relative w-full">
          <Input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            onKeyDown={handleInputKeyDown}
            placeholder={placeholder}
            disabled={disabled}
            className={cn("pr-10 h-10", className)}
            aria-label="Select a date"
          />
          <CalendarIcon className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500 pointer-events-none" />
        </div>
      </PopoverTrigger>

      {/* Lock the popover below the input and stop it from "flipping" */}
      <PopoverContent
        className="w-auto p-0"
        align="start"
        side="top"
        sideOffset={4}
        avoidCollisions={false}
      >
        {mode === "calendar" ? (
          <div className="p-3">
            {/* SINGLE unified header: [ < ] Month YYYY [ > ] */}
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={handlePreviousMonth}
                className="p-1 rounded hover:bg-accent"
                aria-label="Previous month"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>

              <button
                type="button"
                onClick={handleHeaderClick}
                className="text-sm font-semibold cursor-pointer hover:text-primary transition-colors"
                aria-label="Select year"
              >
                {format(displayMonth, "MMMM yyyy")}
              </button>

              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1 rounded hover:bg-accent"
                aria-label="Next month"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* Calendar grid. We hide its internal header/nav so there's no "ghost" month. */}
            <Calendar
              mode="single"
              month={displayMonth}
              onMonthChange={handleMonthChange}
              selected={dateValue}
              onSelect={handleSelect}
              initialFocus
              classNames={{
                caption: "hidden",
                caption_label: "hidden",
                nav: "hidden",
                nav_button: "hidden",
                nav_button_previous: "hidden",
                nav_button_next: "hidden",
              }}
            />
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* Year grid / decade navigation */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handlePreviousDecade}
                className="p-1 hover:bg-accent rounded transition-colors"
                aria-label="Previous decade"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>

              <div className="text-sm font-semibold">
                {previousDecadeStart + 10}-{nextDecadeStart - 1}
              </div>

              <button
                type="button"
                onClick={handleNextDecade}
                className="p-1 hover:bg-accent rounded transition-colors"
                aria-label="Next decade"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 10 }, (_, i) => currentDecadeStart + i).map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => handleYearSelect(year)}
                  className={cn(
                    "p-2 text-sm rounded transition-colors border",
                    currentYear === year
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-transparent hover:bg-accent",
                  )}
                >
                  {year}
                </button>
              ))}
            </div>

            <Button
              type="button"
              onClick={() => setMode("calendar")}
              variant="outline"
              className="w-full"
              size="sm"
            >
              Back to calendar
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function DatePickerButton({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<"calendar" | "yearGrid">("calendar")
  const [displayMonth, setDisplayMonth] = React.useState<Date>(new Date())

  // Normalize incoming value into a Date (or undefined)
  const dateValue = React.useMemo(() => {
    if (!value) return undefined
    if (value instanceof Date) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = new Date(value)
      return isNaN(parsed.getTime()) ? undefined : parsed
    }
    return undefined
  }, [value])

  // When the selected date changes, make sure the visible month matches it
  React.useEffect(() => {
    if (dateValue) {
      setDisplayMonth(new Date(dateValue.getFullYear(), dateValue.getMonth(), 1))
    }
  }, [dateValue])

  const handleSelect = (date: Date | undefined) => {
    if (!date) return
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    onChange(`${year}-${month}-${day}`)
    setOpen(false)
    setMode("calendar")
  }

  const handleMonthChange = (month: Date) => {
    setDisplayMonth(month)
  }

  // Click on "Month YYYY" → go to year grid
  const handleHeaderClick = () => {
    setMode("yearGrid")
  }

  // Month navigation for the unified header
  const handlePreviousMonth = () => {
    setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
  }

  const handleNextMonth = () => {
    setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
  }

  // Year grid logic
  const currentYear = displayMonth.getFullYear()
  const currentDecadeStart = Math.floor(currentYear / 10) * 10
  const previousDecadeStart = currentDecadeStart - 10
  const nextDecadeStart = currentDecadeStart + 10

  const handlePreviousDecade = () => {
    setDisplayMonth(new Date(previousDecadeStart, 0, 1))
  }

  const handleNextDecade = () => {
    setDisplayMonth(new Date(nextDecadeStart, 0, 1))
  }

  const handleYearSelect = (year: number) => {
    setDisplayMonth(new Date(year, displayMonth.getMonth(), 1))
    setMode("calendar")
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "w-full justify-start text-left font-normal h-10",
            !dateValue && "text-muted-foreground",
            className,
          )}
          disabled={disabled}
        >
          <CalendarIcon className="mr-2 h-4 w-4" />
          {dateValue ? format(dateValue, "MMM dd, yyyy") : <span>{placeholder}</span>}
        </Button>
      </PopoverTrigger>

      {/* Lock the popover below the input and stop it from "flipping" */}
      <PopoverContent
        className="w-auto p-0"
        align="start"
        side="top"
        sideOffset={4}
        avoidCollisions={false}
      >
        {mode === "calendar" ? (
          <div className="p-3">
            {/* SINGLE unified header: [ < ] Month YYYY [ > ] */}
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={handlePreviousMonth}
                className="p-1 rounded hover:bg-accent"
                aria-label="Previous month"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>

              <button
                type="button"
                onClick={handleHeaderClick}
                className="text-sm font-semibold cursor-pointer hover:text-primary transition-colors"
                aria-label="Select year"
              >
                {format(displayMonth, "MMMM yyyy")}
              </button>

              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1 rounded hover:bg-accent"
                aria-label="Next month"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* Calendar grid. We hide its internal header/nav so there’s no "ghost" month. */}
            <Calendar
              mode="single"
              month={displayMonth}
              onMonthChange={handleMonthChange}
              selected={dateValue}
              onSelect={handleSelect}
              initialFocus
              classNames={{
                caption: "hidden",
                caption_label: "hidden",
                nav: "hidden",
                nav_button: "hidden",
                nav_button_previous: "hidden",
                nav_button_next: "hidden",
              }}
            />
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* Year grid / decade navigation */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handlePreviousDecade}
                className="p-1 hover:bg-accent rounded transition-colors"
                aria-label="Previous decade"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>

              <div className="text-sm font-semibold">
                {previousDecadeStart + 10}-{nextDecadeStart - 1}
              </div>

              <button
                type="button"
                onClick={handleNextDecade}
                className="p-1 hover:bg-accent rounded transition-colors"
                aria-label="Next decade"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 10 }, (_, i) => currentDecadeStart + i).map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => handleYearSelect(year)}
                  className={cn(
                    "p-2 text-sm rounded transition-colors border",
                    currentYear === year
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-transparent hover:bg-accent",
                  )}
                >
                  {year}
                </button>
              ))}
            </div>

            <Button
              type="button"
              onClick={() => setMode("calendar")}
              variant="outline"
              className="w-full"
              size="sm"
            >
              Back to calendar
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
