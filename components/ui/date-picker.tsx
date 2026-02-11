"use client"

import * as React from "react"
import { format } from "date-fns"
import { CalendarIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

interface DatePickerProps {
  value?: string | Date | null
  onChange: (date: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  required?: boolean
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<"calendar" | "yearGrid">("calendar")
  const [displayMonth, setDisplayMonth] = React.useState<Date>(new Date())
  const [inputValue, setInputValue] = React.useState<string>("")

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

  // Update input display when value changes externally
  React.useEffect(() => {
    if (dateValue) {
      setInputValue(format(dateValue, "MM/dd/yyyy"))
    } else {
      setInputValue("")
    }
  }, [dateValue])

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

  // Format and enforce MM/DD/YYYY format as user types
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value

    // Only allow digits and forward slashes
    val = val.replace(/[^\d/]/g, "")

    // Auto-format as user types: MM/DD/YYYY
    let formatted = ""
    let digitCount = 0

    for (let i = 0; i < val.length; i++) {
      const char = val[i]

      if (char === "/") {
        // Skip slashes from input, we'll add them automatically
        continue
      }

      if (digitCount >= 8) {
        // Max 8 digits (MMDDYYYY)
        break
      }

      formatted += char
      digitCount++

      // Add slashes at the right positions
      if (digitCount === 2 || digitCount === 4) {
        formatted += "/"
      }
    }

    setInputValue(formatted)

    // Only call onChange for complete valid dates or when clearing
    if (formatted === "") {
      // Clear the value
      onChange("")
    } else if (formatted.length === 10 && formatted.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
      // Complete date - validate and process
      const parts = formatted.split("/")
      const month = parseInt(parts[0], 10)
      const day = parseInt(parts[1], 10)
      const year = parseInt(parts[2], 10)

      // Validate ranges
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        // Check if the date is actually valid (catches Feb 30, etc.)
        const testDate = new Date(year, month - 1, day)
        if (testDate.getMonth() === month - 1 && testDate.getDate() === day) {
          // Valid date - convert to YYYY-MM-DD format and notify parent
          const formattedMonth = String(month).padStart(2, "0")
          const formattedDay = String(day).padStart(2, "0")
          onChange(`${year}-${formattedMonth}-${formattedDay}`)
          setDisplayMonth(new Date(year, month - 1, 1))
        }
      }
    }
    // For partial dates (not empty, not complete), don't call onChange - just update display
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div className="relative">
          <Input
            type="text"
            value={inputValue}
            onChange={handleInputChange}
            placeholder={placeholder}
            disabled={disabled}
            className={cn("pr-10", className)}
            autoComplete="off"
          />
          <button
            type="button"
            onClick={() => !disabled && setOpen(true)}
            disabled={disabled}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Open calendar"
          >
            <CalendarIcon className="h-4 w-4" />
          </button>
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
