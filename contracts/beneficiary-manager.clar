;; ============================================
;; Beneficiary Manager Contract
;; ============================================
;; Manages beneficiaries for will documents, including allocation percentages,
;; beneficiary verification, and distribution tracking for automated will execution.

;; ============================================
;; Constants
;; ============================================

;; Error codes
(define-constant ERR-NOT-AUTHORIZED (err u200))
(define-constant ERR-BENEFICIARY-NOT-FOUND (err u201))
(define-constant ERR-BENEFICIARY-ALREADY-EXISTS (err u202))
(define-constant ERR-INVALID-ALLOCATION (err u203))
(define-constant ERR-TOTAL-ALLOCATION-EXCEEDS-100 (err u204))
(define-constant ERR-NO-BENEFICIARIES (err u205))
(define-constant ERR-WILL-NOT-FOUND (err u206))
(define-constant ERR-BENEFICIARY-LIMIT-REACHED (err u207))

;; Maximum beneficiaries per will
(define-constant MAX-BENEFICIARIES u20)

;; Percentage constants
(define-constant PERCENTAGE-BASE u100)

;; ============================================
;; Data Variables
;; ============================================

;; Track beneficiary count per will
(define-data-var beneficiary-count-nonce uint u0)

;; ============================================
;; Data Maps
;; ============================================

;; Main beneficiary storage
;; Maps will-id and beneficiary address to beneficiary details
(define-map beneficiaries
  { will-id: uint, beneficiary: principal }
  {
    allocation-percentage: uint,
    added-at: uint,
    updated-at: uint,
    verified: bool,
    metadata: (string-utf8 256)
  }
)

;; Track total allocation percentage per will
(define-map will-total-allocation
  { will-id: uint }
  { total-percentage: uint }
)

;; Count beneficiaries per will
(define-map will-beneficiary-count
  { will-id: uint }
  { count: uint }
)

;; List of beneficiaries for a will (for iteration)
;; Maps will-id and index to beneficiary principal
(define-map beneficiary-list
  { will-id: uint, index: uint }
  { beneficiary: principal }
)

;; Distribution tracking (after will execution)
(define-map distribution-records
  { will-id: uint, beneficiary: principal }
  {
    distributed: bool,
    distributed-at: (optional uint),
    amount: uint
  }
)

;; ============================================
;; Private Functions
;; ============================================

;; Get current beneficiary count for a will
(define-private (get-beneficiary-count-internal (will-id uint))
  (default-to u0
    (get count (map-get? will-beneficiary-count { will-id: will-id }))
  )
)

;; Increment beneficiary count for a will
(define-private (increment-beneficiary-count (will-id uint))
  (let
    (
      (current-count (get-beneficiary-count-internal will-id))
      (new-count (+ current-count u1))
    )
    (map-set will-beneficiary-count
      { will-id: will-id }
      { count: new-count }
    )
    new-count
  )
)

;; Decrement beneficiary count for a will
(define-private (decrement-beneficiary-count (will-id uint))
  (let
    (
      (current-count (get-beneficiary-count-internal will-id))
      (new-count (if (> current-count u0) (- current-count u1) u0))
    )
    (map-set will-beneficiary-count
      { will-id: will-id }
      { count: new-count }
    )
    new-count
  )
)

;; Get total allocation for a will
(define-private (get-total-allocation-internal (will-id uint))
  (default-to u0
    (get total-percentage (map-get? will-total-allocation { will-id: will-id }))
  )
)

;; Update total allocation for a will
(define-private (update-total-allocation (will-id uint) (new-total uint))
  (map-set will-total-allocation
    { will-id: will-id }
    { total-percentage: new-total }
  )
)

;; ============================================
;; Public Functions - Write Operations
;; ============================================

;; Add a beneficiary to a will
;; @param will-id: ID of the will
;; @param beneficiary: Principal address of the beneficiary
;; @param allocation-percentage: Percentage of assets (0-100)
;; @param metadata: Additional information about beneficiary
;; @returns: (response bool uint) - Success status
(define-public (add-beneficiary 
    (will-id uint) 
    (beneficiary principal) 
    (allocation-percentage uint)
    (metadata (string-utf8 256)))
  (let
    (
      (sender tx-sender)
      (existing-beneficiary (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary }))
      (current-total (get-total-allocation-internal will-id))
      (new-total (+ current-total allocation-percentage))
      (current-count (get-beneficiary-count-internal will-id))
    )
    ;; Validation checks
    (asserts! (is-none existing-beneficiary) ERR-BENEFICIARY-ALREADY-EXISTS)
    (asserts! (and (> allocation-percentage u0) (<= allocation-percentage PERCENTAGE-BASE)) ERR-INVALID-ALLOCATION)
    (asserts! (<= new-total PERCENTAGE-BASE) ERR-TOTAL-ALLOCATION-EXCEEDS-100)
    (asserts! (< current-count MAX-BENEFICIARIES) ERR-BENEFICIARY-LIMIT-REACHED)
    
    ;; Add beneficiary data
    (map-set beneficiaries
      { will-id: will-id, beneficiary: beneficiary }
      {
        allocation-percentage: allocation-percentage,
        added-at: stacks-block-height,
        updated-at: stacks-block-height,
        verified: false,
        metadata: metadata
      }
    )
    
    ;; Add to beneficiary list
    (map-set beneficiary-list
      { will-id: will-id, index: current-count }
      { beneficiary: beneficiary }
    )
    
    ;; Update total allocation
    (update-total-allocation will-id new-total)
    
    ;; Increment count
    (increment-beneficiary-count will-id)
    
    ;; Log event
    (print {
      event: "beneficiary-added",
      will-id: will-id,
      beneficiary: beneficiary,
      allocation-percentage: allocation-percentage
    })
    
    (ok true)
  )
)

;; Update beneficiary allocation percentage
;; @param will-id: ID of the will
;; @param beneficiary: Principal address of the beneficiary
;; @param new-allocation-percentage: New percentage allocation
;; @returns: (response bool uint) - Success status
(define-public (update-beneficiary-allocation
    (will-id uint)
    (beneficiary principal)
    (new-allocation-percentage uint))
  (let
    (
      (beneficiary-data (unwrap! (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary })
                                 ERR-BENEFICIARY-NOT-FOUND))
      (old-allocation (get allocation-percentage beneficiary-data))
      (current-total (get-total-allocation-internal will-id))
      (adjusted-total (- current-total old-allocation))
      (new-total (+ adjusted-total new-allocation-percentage))
    )
    ;; Validation
    (asserts! (and (> new-allocation-percentage u0) (<= new-allocation-percentage PERCENTAGE-BASE))
              ERR-INVALID-ALLOCATION)
    (asserts! (<= new-total PERCENTAGE-BASE) ERR-TOTAL-ALLOCATION-EXCEEDS-100)
    
    ;; Update beneficiary
    (map-set beneficiaries
      { will-id: will-id, beneficiary: beneficiary }
      (merge beneficiary-data {
        allocation-percentage: new-allocation-percentage,
        updated-at: stacks-block-height
      })
    )
    
    ;; Update total allocation
    (update-total-allocation will-id new-total)
    
    ;; Log event
    (print {
      event: "beneficiary-allocation-updated",
      will-id: will-id,
      beneficiary: beneficiary,
      old-allocation: old-allocation,
      new-allocation: new-allocation-percentage
    })
    
    (ok true)
  )
)

;; Remove a beneficiary from a will
;; @param will-id: ID of the will
;; @param beneficiary: Principal address of the beneficiary to remove
;; @returns: (response bool uint) - Success status
(define-public (remove-beneficiary (will-id uint) (beneficiary principal))
  (let
    (
      (beneficiary-data (unwrap! (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary })
                                 ERR-BENEFICIARY-NOT-FOUND))
      (allocation (get allocation-percentage beneficiary-data))
      (current-total (get-total-allocation-internal will-id))
      (new-total (- current-total allocation))
    )
    ;; Remove beneficiary
    (map-delete beneficiaries { will-id: will-id, beneficiary: beneficiary })
    
    ;; Update total allocation
    (update-total-allocation will-id new-total)
    
    ;; Decrement count
    (decrement-beneficiary-count will-id)
    
    ;; Log event
    (print {
      event: "beneficiary-removed",
      will-id: will-id,
      beneficiary: beneficiary
    })
    
    (ok true)
  )
)

;; Mark beneficiary as verified
;; @param will-id: ID of the will
;; @param beneficiary: Principal address to verify
;; @returns: (response bool uint) - Success status
(define-public (verify-beneficiary (will-id uint) (beneficiary principal))
  (let
    (
      (beneficiary-data (unwrap! (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary })
                                 ERR-BENEFICIARY-NOT-FOUND))
    )
    ;; Update verification status
    (map-set beneficiaries
      { will-id: will-id, beneficiary: beneficiary }
      (merge beneficiary-data {
        verified: true,
        updated-at: stacks-block-height
      })
    )
    
    ;; Log event
    (print {
      event: "beneficiary-verified",
      will-id: will-id,
      beneficiary: beneficiary
    })
    
    (ok true)
  )
)

;; Record distribution to beneficiary (called after execution)
;; @param will-id: ID of the will
;; @param beneficiary: Principal address of beneficiary
;; @param amount: Amount distributed
;; @returns: (response bool uint) - Success status
(define-public (record-distribution
    (will-id uint)
    (beneficiary principal)
    (amount uint))
  (begin
    ;; Verify beneficiary exists
    (asserts! (is-some (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary }))
              ERR-BENEFICIARY-NOT-FOUND)
    
    ;; Record distribution
    (map-set distribution-records
      { will-id: will-id, beneficiary: beneficiary }
      {
        distributed: true,
        distributed-at: (some stacks-block-height),
        amount: amount
      }
    )
    
    ;; Log event
    (print {
      event: "distribution-recorded",
      will-id: will-id,
      beneficiary: beneficiary,
      amount: amount
    })
    
    (ok true)
  )
)

;; ============================================
;; Public Functions - Read Operations
;; ============================================

;; Get beneficiary details
;; @param will-id: ID of the will
;; @param beneficiary: Principal address
;; @returns: (optional beneficiary-data)
(define-read-only (get-beneficiary (will-id uint) (beneficiary principal))
  (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary })
)

;; Get beneficiary by index
;; @param will-id: ID of the will
;; @param index: Index in beneficiary list
;; @returns: (optional principal)
(define-read-only (get-beneficiary-by-index (will-id uint) (index uint))
  (map-get? beneficiary-list { will-id: will-id, index: index })
)

;; Get total allocation percentage for a will
;; @param will-id: ID of the will
;; @returns: uint - Total percentage allocated
(define-read-only (get-total-allocation (will-id uint))
  (get-total-allocation-internal will-id)
)

;; Get number of beneficiaries for a will
;; @param will-id: ID of the will
;; @returns: uint - Number of beneficiaries
(define-read-only (get-beneficiary-count (will-id uint))
  (get-beneficiary-count-internal will-id)
)

;; Check if beneficiary exists
;; @param will-id: ID of the will
;; @param beneficiary: Principal address
;; @returns: bool - True if beneficiary exists
(define-read-only (is-beneficiary (will-id uint) (beneficiary principal))
  (is-some (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary }))
)

;; Check if beneficiary is verified
;; @param will-id: ID of the will
;; @param beneficiary: Principal address
;; @returns: (response bool uint)
(define-read-only (is-beneficiary-verified (will-id uint) (beneficiary principal))
  (let
    (
      (beneficiary-data (unwrap! (map-get? beneficiaries { will-id: will-id, beneficiary: beneficiary })
                                 ERR-BENEFICIARY-NOT-FOUND))
    )
    (ok (get verified beneficiary-data))
  )
)

;; Get distribution record
;; @param will-id: ID of the will
;; @param beneficiary: Principal address
;; @returns: (optional distribution-data)
(define-read-only (get-distribution-record (will-id uint) (beneficiary principal))
  (map-get? distribution-records { will-id: will-id, beneficiary: beneficiary })
)

;; Validate that total allocation equals 100%
;; @param will-id: ID of the will
;; @returns: (response bool uint)
(define-read-only (validate-allocation-complete (will-id uint))
  (let
    (
      (total (get-total-allocation-internal will-id))
    )
    (ok (is-eq total PERCENTAGE-BASE))
  )
)

