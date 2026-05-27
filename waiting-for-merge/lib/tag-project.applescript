on run argv
	set target to item 1 of argv
	set tagName to item 2 of argv

	tell application "OmniFocus"
		tell document 1
			-- find project by name (fuzzy) or ID
			set proj to missing value
			try
				set proj to flattened project id target
			on error
				try
					set proj to first flattened project whose name contains target
				on error
					log "Project not found: " & target
					return
				end try
			end try

			-- find tag
			set theTag to missing value
			try
				set theTag to flattened tag tagName
			on error
				log "Tag not found: " & tagName & " — use 'ofu list-tags' to see available tags"
				return
			end try

			copy theTag to end of tags of proj
			log "Tagged " & (name of proj) & " with [" & tagName & "]"
		end tell
	end tell
end run
