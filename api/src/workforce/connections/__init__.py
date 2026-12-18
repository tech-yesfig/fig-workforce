"""Connections: the things the office watches (repos, inboxes, websites, vendor accounts).

Every connector is read-only by construction: it issues GET/HEAD requests, read-only IMAP
commands or read-only git commands, and nothing else. What a connector notices becomes a Signal,
and the brain (workforce.brain) decides what the office does about it.
"""
