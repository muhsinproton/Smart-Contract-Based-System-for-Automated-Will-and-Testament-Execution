;; ============================================
;; Will Registry Contract
;; ============================================
;; A decentralized registry for creating, managing, and tracking will documents
;; on the Stacks blockchain. This contract handles will creation, modification,
;; revocation, and status tracking with full ownership verification.

;; ============================================
;; Constants
;; ============================================

;; Contract owner
(define-constant CONTRACT-OWNER tx-sender)

;; Error codes
(define-constant ERR-NOT-AUTHORIZED (err u100))
(define-constant ERR-WILL-NOT-FOUND (err u101))
(define-constant ERR-WILL-ALREADY-EXISTS (err u102))
(define-constant ERR-WILL-ALREADY-EXECUTED (err u103))
(define-constant ERR-WILL-ALREADY-REVOKED (err u104))
(define-constant ERR-INVALID-EXECUTION-TIME (err u105))
(define-constant ERR-INVALID-STATUS (err u106))
(define-constant ERR-TESTATOR-MISMATCH (err u107))

;; Will status constants
(define-constant STATUS-ACTIVE u1)
(define-constant STATUS-EXECUTED u2)
(define-constant STATUS-REVOKED u3)
(define-constant STATUS-PENDING u4)

;; ============================================
;; Data Variables
;; ============================================

;; Counter for will IDs
(define-data-var will-id-nonce uint u0)

;; ============================================
;; Data Maps
;; ============================================

;; Main will registry storage
;; Maps will-id to will details
(define-map wills
  { will-id: uint }
  {
    testator: principal,
    created-at: uint,
    updated-at: uint,
    execution-time: uint,
    status: uint,
    metadata-uri: (string-utf8 256),
    asset-vault-contract: (optional principal)
  }
)

;; Maps testator to their will ID
(define-map testator-to-will
  { testator: principal }
  { will-id: uint }
)

;; Execution log for audit trail
(define-map execution-log
  { will-id: uint }
  {
    executed-at: uint,
    executor: principal,
    final-status: uint
  }
)

;; ============================================
;; Private Functions
;; ============================================

;; Generate next will ID
(define-private (get-next-will-id)
  (let
    (
      (current-id (var-get will-id-nonce))
      (next-id (+ current-id u1))
    )
    (var-set will-id-nonce next-id)
    next-id
  )
)

;; Validate will status transition
(define-private (is-valid-status-transition (current-status uint) (new-status uint))
  (or
    ;; Active can go to Executed or Revoked
    (and (is-eq current-status STATUS-ACTIVE)
         (or (is-eq new-status STATUS-EXECUTED)
             (is-eq new-status STATUS-REVOKED)))
    ;; Pending can go to Active
    (and (is-eq current-status STATUS-PENDING)
         (is-eq new-status STATUS-ACTIVE))
  )
)

;; ============================================
;; Public Functions - Write Operations
;; ============================================

;; Create a new will
;; @param execution-time: Block height or timestamp when will should be executable
;; @param metadata-uri: URI pointing to will document metadata (IPFS, etc.)
;; @returns: (response uint uint) - Will ID on success
(define-public (create-will (execution-time uint) (metadata-uri (string-utf8 256)))
  (let
    (
      (testator tx-sender)
      (existing-will (map-get? testator-to-will { testator: testator }))
      (new-will-id (get-next-will-id))
      (current-block stacks-block-height)
    )
    ;; Validate inputs
    (asserts! (is-none existing-will) ERR-WILL-ALREADY-EXISTS)
    (asserts! (> execution-time current-block) ERR-INVALID-EXECUTION-TIME)
    
    ;; Store will data
    (map-set wills
      { will-id: new-will-id }
      {
        testator: testator,
        created-at: current-block,
        updated-at: current-block,
        execution-time: execution-time,
        status: STATUS-ACTIVE,
        metadata-uri: metadata-uri,
        asset-vault-contract: none
      }
    )
    
    ;; Map testator to will
    (map-set testator-to-will
      { testator: testator }
      { will-id: new-will-id }
    )
    
    ;; Log creation event
    (print {
      event: "will-created",
      will-id: new-will-id,
      testator: testator,
      execution-time: execution-time
    })
    
    (ok new-will-id)
  )
)

;; Update will metadata
;; @param will-id: ID of the will to update
;; @param new-metadata-uri: New metadata URI
;; @returns: (response bool uint) - Success status
(define-public (update-will-metadata (will-id uint) (new-metadata-uri (string-utf8 256)))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (testator (get testator will-data))
      (status (get status will-data))
    )
    ;; Authorization checks
    (asserts! (is-eq tx-sender testator) ERR-NOT-AUTHORIZED)
    (asserts! (is-eq status STATUS-ACTIVE) ERR-INVALID-STATUS)
    
    ;; Update will data
    (map-set wills
      { will-id: will-id }
      (merge will-data {
        metadata-uri: new-metadata-uri,
        updated-at: stacks-block-height
      })
    )
    
    ;; Log update event
    (print {
      event: "will-updated",
      will-id: will-id,
      testator: testator
    })
    
    (ok true)
  )
)

;; Update execution time
;; @param will-id: ID of the will
;; @param new-execution-time: New execution time/block
;; @returns: (response bool uint) - Success status
(define-public (update-execution-time (will-id uint) (new-execution-time uint))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (testator (get testator will-data))
      (status (get status will-data))
    )
    ;; Authorization and validation
    (asserts! (is-eq tx-sender testator) ERR-NOT-AUTHORIZED)
    (asserts! (is-eq status STATUS-ACTIVE) ERR-INVALID-STATUS)
    (asserts! (> new-execution-time stacks-block-height) ERR-INVALID-EXECUTION-TIME)
    
    ;; Update execution time
    (map-set wills
      { will-id: will-id }
      (merge will-data {
        execution-time: new-execution-time,
        updated-at: stacks-block-height
      })
    )
    
    ;; Log update event
    (print {
      event: "execution-time-updated",
      will-id: will-id,
      new-execution-time: new-execution-time
    })
    
    (ok true)
  )
)

;; Link asset vault contract to will
;; @param will-id: ID of the will
;; @param vault-contract: Principal of the asset vault contract
;; @returns: (response bool uint) - Success status
(define-public (link-asset-vault (will-id uint) (vault-contract principal))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (testator (get testator will-data))
    )
    ;; Only testator can link vault
    (asserts! (is-eq tx-sender testator) ERR-NOT-AUTHORIZED)
    
    ;; Update vault contract
    (map-set wills
      { will-id: will-id }
      (merge will-data {
        asset-vault-contract: (some vault-contract),
        updated-at: stacks-block-height
      })
    )
    
    (ok true)
  )
)

;; Revoke a will
;; @param will-id: ID of the will to revoke
;; @returns: (response bool uint) - Success status
(define-public (revoke-will (will-id uint))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (testator (get testator will-data))
      (status (get status will-data))
    )
    ;; Authorization checks
    (asserts! (is-eq tx-sender testator) ERR-NOT-AUTHORIZED)
    (asserts! (is-eq status STATUS-ACTIVE) ERR-WILL-ALREADY-REVOKED)
    
    ;; Update status to revoked
    (map-set wills
      { will-id: will-id }
      (merge will-data {
        status: STATUS-REVOKED,
        updated-at: stacks-block-height
      })
    )
    
    ;; Log revocation
    (map-set execution-log
      { will-id: will-id }
      {
        executed-at: stacks-block-height,
        executor: tx-sender,
        final-status: STATUS-REVOKED
      }
    )
    
    ;; Log revocation event
    (print {
      event: "will-revoked",
      will-id: will-id,
      testator: testator
    })
    
    (ok true)
  )
)

;; Mark will as executed (called by execution engine)
;; @param will-id: ID of the will
;; @param executor: Principal who triggered execution
;; @returns: (response bool uint) - Success status
(define-public (mark-as-executed (will-id uint) (executor principal))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (status (get status will-data))
    )
    ;; Status validation
    (asserts! (is-eq status STATUS-ACTIVE) ERR-WILL-ALREADY-EXECUTED)
    
    ;; Update status to executed
    (map-set wills
      { will-id: will-id }
      (merge will-data {
        status: STATUS-EXECUTED,
        updated-at: stacks-block-height
      })
    )
    
    ;; Log execution
    (map-set execution-log
      { will-id: will-id }
      {
        executed-at: stacks-block-height,
        executor: executor,
        final-status: STATUS-EXECUTED
      }
    )
    
    ;; Log execution event
    (print {
      event: "will-executed",
      will-id: will-id,
      executor: executor
    })
    
    (ok true)
  )
)

;; ============================================
;; Public Functions - Read Operations
;; ============================================

;; Get will details by ID
;; @param will-id: ID of the will
;; @returns: (optional will-data)
(define-read-only (get-will (will-id uint))
  (map-get? wills { will-id: will-id })
)

;; Get will ID by testator
;; @param testator: Principal of the testator
;; @returns: (optional uint) - Will ID if exists
(define-read-only (get-will-by-testator (testator principal))
  (map-get? testator-to-will { testator: testator })
)

;; Get execution log for a will
;; @param will-id: ID of the will
;; @returns: (optional execution-log-data)
(define-read-only (get-execution-log (will-id uint))
  (map-get? execution-log { will-id: will-id })
)

;; Check if will is executable (time-based)
;; @param will-id: ID of the will
;; @returns: (response bool uint) - True if executable
(define-read-only (is-will-executable (will-id uint))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
      (execution-time (get execution-time will-data))
      (status (get status will-data))
    )
    (ok (and
      (is-eq status STATUS-ACTIVE)
      (>= stacks-block-height execution-time)
    ))
  )
)

;; Get current will ID nonce
;; @returns: uint - Current nonce value
(define-read-only (get-will-count)
  (var-get will-id-nonce)
)

;; Verify testator ownership
;; @param will-id: ID of the will
;; @param testator: Principal to verify
;; @returns: (response bool uint) - True if testator owns will
(define-read-only (verify-testator (will-id uint) (testator principal))
  (let
    (
      (will-data (unwrap! (map-get? wills { will-id: will-id }) ERR-WILL-NOT-FOUND))
    )
    (ok (is-eq (get testator will-data) testator))
  )
)

